from __future__ import annotations

import asyncio
import logging
import re
from datetime import datetime, timezone
from typing import Any

import httpx

from platforms.base import PlatformScraper

logger = logging.getLogger(__name__)

HN_API = "https://hacker-news.firebaseio.com/v0"
WHO_IS_HIRING_RE = re.compile(r"Ask HN: Who is hiring\?", re.IGNORECASE)


class HackerNewsScraper(PlatformScraper):
    """Scrapes HackerNews 'Who is Hiring?' monthly threads.

    Sources are ignored — it auto-discovers the latest thread from the
    HN 'whoishiring' user's submissions."""

    @property
    def platform_name(self) -> str:
        return "hackernews"

    async def scrape(self, sources: list[str], limit: int = 100) -> list[dict[str, Any]]:
        try:
            import certifi, ssl
            ssl_ctx = ssl.create_default_context(cafile=certifi.where())
            verify = ssl_ctx
        except Exception:
            verify = False
        async with httpx.AsyncClient(timeout=30.0, verify=verify) as client:
            thread_id = await self._find_latest_thread(client)
            if not thread_id:
                logger.warning("No 'Who is Hiring?' thread found")
                return []

            thread = await self._fetch_item(client, thread_id)
            if not thread:
                return []

            kid_ids = thread.get("kids", [])[:limit]
            tasks = [self._fetch_item(client, kid) for kid in kid_ids]
            results = await asyncio.gather(*tasks, return_exceptions=True)

            posts = []
            for r in results:
                if isinstance(r, dict) and r.get("text"):
                    posts.append(r)

            return posts

    def normalize(self, raw: dict[str, Any]) -> dict[str, Any]:
        text = raw.get("text", "")
        lines = text.split("<p>") if "<p>" in text else text.split("\n")
        title = lines[0][:200] if lines else "HN Comment"
        body = text

        created_utc = raw.get("time", 0)
        created_dt = datetime.fromtimestamp(created_utc, tz=timezone.utc) if created_utc else datetime.now(timezone.utc)

        return {
            "reddit_id": f"hn_{raw.get('id', '')}",
            "title": re.sub(r"<[^>]+>", "", title).strip(),
            "body": re.sub(r"<[^>]+>", "", body).strip(),
            "author": raw.get("by", "anonymous"),
            "subreddit": "hackernews",
            "url": f"https://news.ycombinator.com/item?id={raw.get('id', '')}",
            "flair": "Who is Hiring?",
            "created_at": created_dt,
            "author_karma": 0,
            "author_age_days": 0,
            "source_platform": "hackernews",
        }

    async def _find_latest_thread(self, client: httpx.AsyncClient) -> int | None:
        try:
            resp = await client.get(f"{HN_API}/user/whoishiring.json")
            resp.raise_for_status()
            user = resp.json()
            submitted = user.get("submitted", [])[:10]

            for item_id in submitted:
                item = await self._fetch_item(client, item_id)
                if item and WHO_IS_HIRING_RE.search(item.get("title", "")):
                    return item_id
        except Exception as e:
            logger.error("Failed to find HN hiring thread: %s", e)
        return None

    async def _fetch_item(self, client: httpx.AsyncClient, item_id: int) -> dict[str, Any] | None:
        try:
            resp = await client.get(f"{HN_API}/item/{item_id}.json")
            resp.raise_for_status()
            return resp.json()
        except Exception as e:
            logger.warning("Failed to fetch HN item %d: %s", item_id, e)
            return None
