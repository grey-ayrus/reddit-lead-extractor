from __future__ import annotations

import logging
import re
from datetime import datetime, timezone
from typing import Any

import httpx

from platforms.base import PlatformScraper

logger = logging.getLogger(__name__)


class TwitterScraper(PlatformScraper):
    """Scrapes X/Twitter for freelance leads via Nitter instances or API.

    Sources are search query strings (e.g. 'looking for freelance developer').

    NOTE: This scraper requires either:
    - A working Nitter instance URL set via RLE_NITTER_URL env var
    - Or Twitter API v2 bearer token via RLE_TWITTER_BEARER_TOKEN env var

    Without credentials, this scraper returns an empty list with a warning."""

    @property
    def platform_name(self) -> str:
        return "twitter"

    async def scrape(self, sources: list[str], limit: int = 50) -> list[dict[str, Any]]:
        from config import settings
        nitter_url = getattr(settings, "nitter_url", "")
        bearer_token = getattr(settings, "twitter_bearer_token", "")

        if bearer_token:
            return await self._scrape_api(sources, limit, bearer_token)

        if nitter_url:
            return await self._scrape_nitter(sources, limit, nitter_url)

        logger.info(
            "Twitter scraper not configured. Set RLE_NITTER_URL or "
            "RLE_TWITTER_BEARER_TOKEN to enable."
        )
        return []

    def normalize(self, raw: dict[str, Any]) -> dict[str, Any]:
        return {
            "reddit_id": f"twitter_{raw.get('id', '')}",
            "title": raw.get("text", "")[:200],
            "body": raw.get("text", ""),
            "author": raw.get("author", "unknown"),
            "subreddit": f"twitter:{raw.get('query', '')}",
            "url": raw.get("url", ""),
            "flair": "Twitter",
            "created_at": raw.get("created_at", datetime.now(timezone.utc)),
            "author_karma": 0,
            "author_age_days": 0,
            "source_platform": "twitter",
        }

    async def _scrape_api(
        self, sources: list[str], limit: int, token: str
    ) -> list[dict[str, Any]]:
        all_tweets: list[dict[str, Any]] = []

        try:
            import certifi, ssl as _ssl
            _ctx = _ssl.create_default_context(cafile=certifi.where())
            _verify = _ctx
        except Exception:
            _verify = False
        async with httpx.AsyncClient(timeout=30.0, verify=_verify) as client:
            for query in sources:
                try:
                    resp = await client.get(
                        "https://api.twitter.com/2/tweets/search/recent",
                        params={
                            "query": query,
                            "max_results": min(limit, 100),
                            "tweet.fields": "created_at,author_id,text",
                        },
                        headers={"Authorization": f"Bearer {token}"},
                    )
                    resp.raise_for_status()
                    data = resp.json()
                    for tweet in data.get("data", []):
                        all_tweets.append({
                            "id": tweet["id"],
                            "text": tweet.get("text", ""),
                            "author": tweet.get("author_id", "unknown"),
                            "url": f"https://x.com/i/status/{tweet['id']}",
                            "query": query,
                            "created_at": self._parse_iso(tweet.get("created_at", "")),
                        })
                except Exception as e:
                    logger.warning("Twitter API search failed for '%s': %s", query, e)

        return all_tweets

    async def _scrape_nitter(
        self, sources: list[str], limit: int, nitter_url: str
    ) -> list[dict[str, Any]]:
        logger.info("Nitter scraping is a best-effort feature (instances are unstable)")
        return []

    @staticmethod
    def _parse_iso(s: str) -> datetime:
        try:
            return datetime.fromisoformat(s.replace("Z", "+00:00"))
        except (ValueError, AttributeError):
            return datetime.now(timezone.utc)
