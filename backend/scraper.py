from __future__ import annotations

import asyncio
import logging
import ssl
from datetime import datetime, timezone
from typing import Any

import certifi
import hashlib
import httpx

from config import settings

logger = logging.getLogger(__name__)

REDDIT_JSON_BASE = "https://www.reddit.com/r/{subreddit}/new.json"
REDDIT_COMMENTS_BASE = "https://www.reddit.com/r/{subreddit}/comments/{post_id}.json"

MAX_RETRIES = 3
INITIAL_BACKOFF = 2.0
RATE_LIMIT_DELAY = 1.5


def _ssl_context() -> ssl.SSLContext | bool:
    try:
        ctx = ssl.create_default_context(cafile=certifi.where())
        return ctx
    except Exception:
        return False


async def _fetch_subreddit_json(
    client: httpx.AsyncClient,
    subreddit: str,
    limit: int = 50,
    after: str | None = None,
) -> tuple[list[dict[str, Any]], str | None]:
    params: dict[str, Any] = {"limit": limit, "raw_json": 1}
    if after:
        params["after"] = after

    url = REDDIT_JSON_BASE.format(subreddit=subreddit)

    for attempt in range(MAX_RETRIES):
        try:
            resp = await client.get(url, params=params)

            if resp.status_code == 429:
                retry_after = float(resp.headers.get("Retry-After", INITIAL_BACKOFF * (2 ** attempt)))
                logger.warning("Rate limited on r/%s, retrying in %.1fs", subreddit, retry_after)
                await asyncio.sleep(retry_after)
                continue

            resp.raise_for_status()
            data = resp.json()
            children = data.get("data", {}).get("children", [])
            next_after = data.get("data", {}).get("after")
            posts = [c["data"] for c in children if c.get("kind") == "t3"]
            return posts, next_after

        except httpx.HTTPStatusError as e:
            if e.response.status_code >= 500:
                await asyncio.sleep(INITIAL_BACKOFF * (2 ** attempt))
                continue
            raise
        except (httpx.ConnectError, httpx.TimeoutException):
            if attempt < MAX_RETRIES - 1:
                await asyncio.sleep(INITIAL_BACKOFF * (2 ** attempt))
                continue
            raise

    return [], None


async def _fetch_comments_json(
    client: httpx.AsyncClient, subreddit: str, post_id: str, limit: int = 20
) -> list[dict[str, Any]]:
    url = REDDIT_COMMENTS_BASE.format(subreddit=subreddit, post_id=post_id)
    try:
        resp = await client.get(url, params={"limit": limit, "raw_json": 1})
        resp.raise_for_status()
        data = resp.json()
    except Exception as e:
        logger.warning("Failed to fetch comments for %s/%s: %s", subreddit, post_id, e)
        return []

    comments = []
    if isinstance(data, list) and len(data) > 1:
        for c in data[1].get("data", {}).get("children", []):
            if c.get("kind") != "t1":
                continue
            cd = c["data"]
            if len(cd.get("body", "")) < 50:
                continue
            comments.append(cd)
    return comments


def _try_praw(subreddit_name: str, limit: int = 50) -> list[dict[str, Any]]:
    if not settings.reddit_client_id or not settings.reddit_client_secret:
        return []

    try:
        import praw
        reddit = praw.Reddit(
            client_id=settings.reddit_client_id,
            client_secret=settings.reddit_client_secret,
            user_agent=settings.reddit_user_agent,
        )
        sub = reddit.subreddit(subreddit_name)
        posts = []
        for submission in sub.new(limit=limit):
            posts.append({
                "id": submission.id,
                "title": submission.title,
                "selftext": submission.selftext or "",
                "author": str(submission.author) if submission.author else "[deleted]",
                "subreddit": subreddit_name,
                "permalink": submission.permalink,
                "link_flair_text": submission.link_flair_text,
                "created_utc": submission.created_utc,
                "author_karma": (
                    getattr(submission.author, "link_karma", 0)
                    + getattr(submission.author, "comment_karma", 0)
                ) if submission.author else 0,
                "author_created_utc": (
                    getattr(submission.author, "created_utc", 0)
                ) if submission.author else 0,
                "num_comments": getattr(submission, "num_comments", 0),
                "source_type": "post",
            })
        return posts
    except Exception as e:
        logger.warning("PRAW scrape failed for r/%s: %s", subreddit_name, e)
        return []


async def _scrape_pages(
    subreddit_name: str, limit: int, max_pages: int, verify: ssl.SSLContext | bool
) -> list[dict[str, Any]]:
    headers = {"User-Agent": settings.reddit_user_agent}
    all_posts: list[dict[str, Any]] = []
    async with httpx.AsyncClient(
        headers=headers, timeout=30.0, follow_redirects=True, verify=verify,
    ) as client:
        after: str | None = None
        per_page = min(limit, 100)
        remaining = limit * max_pages

        for page_num in range(max_pages):
            try:
                posts, after = await _fetch_subreddit_json(client, subreddit_name, per_page, after)
            except Exception as e:
                logger.error("Scrape r/%s page %d failed: %s", subreddit_name, page_num + 1, e)
                break

            all_posts.extend(posts)
            remaining -= len(posts)

            if not after or not posts or remaining <= 0:
                break

            await asyncio.sleep(RATE_LIMIT_DELAY)

    return all_posts


async def scrape_subreddit(
    subreddit_name: str,
    limit: int = 50,
    max_pages: int = 3,
) -> list[dict[str, Any]]:
    praw_posts = await asyncio.to_thread(_try_praw, subreddit_name, limit)
    if praw_posts:
        return praw_posts

    ssl_ctx = _ssl_context()
    all_posts = await _scrape_pages(subreddit_name, limit, max_pages, ssl_ctx)
    if not all_posts and ssl_ctx is not False:
        all_posts = await _scrape_pages(subreddit_name, limit, max_pages, False)

    results = []
    for p in all_posts:
        results.append({
            "id": p.get("id", ""),
            "title": p.get("title", ""),
            "selftext": p.get("selftext", ""),
            "author": p.get("author", "[deleted]"),
            "subreddit": subreddit_name,
            "permalink": p.get("permalink", ""),
            "link_flair_text": p.get("link_flair_text"),
            "created_utc": p.get("created_utc", 0),
            "author_karma": 0,
            "author_created_utc": 0,
            "num_comments": p.get("num_comments", 0),
            "source_type": "post",
        })
    return results


async def scrape_comments_for_sub(
    subreddit_name: str, post_ids: list[str], limit: int = 10
) -> list[dict[str, Any]]:
    headers = {"User-Agent": settings.reddit_user_agent}
    ssl_ctx = _ssl_context()
    all_comments: list[dict[str, Any]] = []

    verify_options = [ssl_ctx] if ssl_ctx is not False else [False]
    if ssl_ctx is not False:
        verify_options.append(False)

    for verify in verify_options:
        try:
            return await _scrape_comments_impl(subreddit_name, post_ids, limit, headers, verify)
        except Exception:
            continue
    return []


async def _scrape_comments_impl(
    subreddit_name: str, post_ids: list[str], limit: int,
    headers: dict, verify: ssl.SSLContext | bool,
) -> list[dict[str, Any]]:
    all_comments: list[dict[str, Any]] = []
    async with httpx.AsyncClient(
        headers=headers, timeout=30.0, follow_redirects=True, verify=verify,
    ) as client:
        for post_id in post_ids[:5]:
            comments = await _fetch_comments_json(client, subreddit_name, post_id, limit)
            for c in comments:
                all_comments.append({
                    "id": f"{post_id}_c_{c.get('id', '')}",
                    "title": f"[Comment] Re: {post_id}",
                    "selftext": c.get("body", ""),
                    "author": c.get("author", "[deleted]"),
                    "subreddit": subreddit_name,
                    "permalink": c.get("permalink", ""),
                    "link_flair_text": None,
                    "created_utc": c.get("created_utc", 0),
                    "author_karma": 0,
                    "author_created_utc": 0,
                    "source_type": "comment",
                })
            await asyncio.sleep(RATE_LIMIT_DELAY)

    return all_comments


async def scrape_all(
    subreddit_names: list[str], limit: int = 50, scrape_comments_flag: bool = True
) -> list[dict[str, Any]]:
    all_posts: list[dict[str, Any]] = []
    semaphore = asyncio.Semaphore(3)

    async def _scrape_with_limit(name: str) -> list[dict[str, Any]]:
        async with semaphore:
            result = await scrape_subreddit(name, limit)
            await asyncio.sleep(RATE_LIMIT_DELAY)
            return result

    tasks = [_scrape_with_limit(name) for name in subreddit_names]
    results = await asyncio.gather(*tasks, return_exceptions=True)

    post_ids_by_sub: dict[str, list[str]] = {}
    for r in results:
        if isinstance(r, list):
            all_posts.extend(r)
            for p in r:
                sub = p.get("subreddit", "")
                pid = p.get("id", "")
                if sub and pid:
                    post_ids_by_sub.setdefault(sub, []).append(pid)
        else:
            logger.error("Scrape task error: %s", r)

    if scrape_comments_flag and post_ids_by_sub:
        hiring_tags = {"hiring", "task", "paid", "[hiring]", "looking for"}
        comment_tasks = []
        for sub, pids in post_ids_by_sub.items():
            hiring_pids = []
            for p in all_posts:
                if p.get("subreddit") == sub and p.get("id") in pids:
                    title_lower = p.get("title", "").lower()
                    if any(tag in title_lower for tag in hiring_tags):
                        hiring_pids.append(p["id"])
            if hiring_pids:
                comment_tasks.append(scrape_comments_for_sub(sub, hiring_pids[:5]))

        if comment_tasks:
            comment_results = await asyncio.gather(*comment_tasks, return_exceptions=True)
            for cr in comment_results:
                if isinstance(cr, list):
                    all_posts.extend(cr)

    return all_posts


def normalize_post(raw: dict[str, Any]) -> dict[str, Any]:
    created_utc = raw.get("created_utc", 0)
    created_dt = datetime.fromtimestamp(created_utc, tz=timezone.utc) if created_utc else datetime.now(timezone.utc)

    author_created = raw.get("author_created_utc", 0)
    if author_created:
        age_days = (datetime.now(timezone.utc) - datetime.fromtimestamp(author_created, tz=timezone.utc)).days
    else:
        age_days = 0

    return {
        "reddit_id": raw.get("id") or hashlib.md5(f"{raw.get('title','')}{raw.get('author','')}".encode()).hexdigest()[:16],
        "title": raw.get("title", ""),
        "body": raw.get("selftext", ""),
        "author": raw.get("author", "[deleted]"),
        "subreddit": raw.get("subreddit", ""),
        "url": f"https://www.reddit.com{raw.get('permalink', '')}",
        "flair": raw.get("link_flair_text"),
        "created_at": created_dt,
        "author_karma": raw.get("author_karma", 0),
        "author_age_days": age_days,
        "num_comments": raw.get("num_comments", 0),
        "source_type": raw.get("source_type", "post"),
    }
