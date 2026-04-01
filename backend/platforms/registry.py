from __future__ import annotations

from platforms.base import PlatformScraper
from platforms.reddit import RedditScraper
from platforms.hackernews import HackerNewsScraper
from platforms.upwork import UpworkScraper
from platforms.twitter import TwitterScraper

_SCRAPERS: dict[str, PlatformScraper] = {}


def _init():
    global _SCRAPERS
    _SCRAPERS = {
        "reddit": RedditScraper(),
        "hackernews": HackerNewsScraper(),
        "upwork": UpworkScraper(),
        "twitter": TwitterScraper(),
    }


_init()


def get_scraper(platform: str) -> PlatformScraper | None:
    return _SCRAPERS.get(platform)


def get_all_scrapers() -> dict[str, PlatformScraper]:
    return dict(_SCRAPERS)


def register_scraper(platform: str, scraper: PlatformScraper) -> None:
    _SCRAPERS[platform] = scraper


def available_platforms() -> list[str]:
    return list(_SCRAPERS.keys())
