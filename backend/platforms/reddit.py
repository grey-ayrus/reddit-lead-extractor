from __future__ import annotations

from datetime import datetime, timezone
from typing import Any

from platforms.base import PlatformScraper
from scraper import scrape_all, normalize_post as _normalize


class RedditScraper(PlatformScraper):
    """Production Reddit scraper using PRAW + public JSON fallback."""

    @property
    def platform_name(self) -> str:
        return "reddit"

    async def scrape(self, sources: list[str], limit: int = 50) -> list[dict[str, Any]]:
        return await scrape_all(sources, limit)

    def normalize(self, raw: dict[str, Any]) -> dict[str, Any]:
        result = _normalize(raw)
        result["source_platform"] = "reddit"
        return result
