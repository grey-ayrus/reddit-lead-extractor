from __future__ import annotations

import abc
from typing import Any


class PlatformScraper(abc.ABC):
    """Strategy interface for multi-platform scraping.

    Each platform implements scrape() which returns a list of raw post dicts
    in a normalized shape compatible with normalize_post()."""

    @property
    @abc.abstractmethod
    def platform_name(self) -> str:
        ...

    @abc.abstractmethod
    async def scrape(self, sources: list[str], limit: int = 50) -> list[dict[str, Any]]:
        """Scrape the given sources (subreddit names, thread URLs, etc.)
        and return raw post dicts."""
        ...

    @abc.abstractmethod
    def normalize(self, raw: dict[str, Any]) -> dict[str, Any]:
        """Normalize a raw post into the standard shape for parsing/scoring."""
        ...
