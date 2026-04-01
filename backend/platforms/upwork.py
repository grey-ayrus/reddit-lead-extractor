from __future__ import annotations

import logging
import re
import xml.etree.ElementTree as ET
from datetime import datetime, timezone
from email.utils import parsedate_to_datetime
from typing import Any

import httpx

from platforms.base import PlatformScraper

logger = logging.getLogger(__name__)

UPWORK_RSS_URL = "https://www.upwork.com/ab/feed/jobs/rss"


class UpworkScraper(PlatformScraper):
    """Scrapes Upwork job postings via their public RSS feeds.

    Sources are search query strings (e.g. 'python developer', 'react')."""

    @property
    def platform_name(self) -> str:
        return "upwork"

    async def scrape(self, sources: list[str], limit: int = 50) -> list[dict[str, Any]]:
        all_posts: list[dict[str, Any]] = []

        try:
            import certifi, ssl as _ssl
            _ctx = _ssl.create_default_context(cafile=certifi.where())
            _verify = _ctx
        except Exception:
            _verify = False
        async with httpx.AsyncClient(timeout=30.0, verify=_verify, follow_redirects=True) as client:
            for query in sources:
                try:
                    resp = await client.get(
                        UPWORK_RSS_URL,
                        params={"q": query, "sort": "recency"},
                        headers={"User-Agent": "LeadExtractor/2.0"},
                    )
                    resp.raise_for_status()
                    items = self._parse_rss(resp.text, query)
                    all_posts.extend(items[:limit])
                except Exception as e:
                    logger.warning("Upwork RSS scrape failed for '%s': %s", query, e)

        return all_posts

    def normalize(self, raw: dict[str, Any]) -> dict[str, Any]:
        return {
            "reddit_id": f"upwork_{raw.get('guid', '')}",
            "title": raw.get("title", ""),
            "body": raw.get("description", ""),
            "author": "upwork_client",
            "subreddit": f"upwork:{raw.get('query', '')}",
            "url": raw.get("link", ""),
            "flair": "Upwork",
            "created_at": raw.get("created_at", datetime.now(timezone.utc)),
            "author_karma": 0,
            "author_age_days": 0,
            "source_platform": "upwork",
        }

    def _parse_rss(self, xml_text: str, query: str) -> list[dict[str, Any]]:
        items = []
        try:
            if len(xml_text) > 5_000_000:
                logger.warning("Upwork RSS too large (%d bytes), skipping", len(xml_text))
                return items
            root = ET.fromstring(xml_text)
            for item in root.iter("item"):
                title = item.findtext("title", "")
                desc = item.findtext("description", "")
                link = item.findtext("link", "")
                guid = item.findtext("guid", "")
                pub_date = item.findtext("pubDate", "")

                created_at = datetime.now(timezone.utc)
                if pub_date:
                    try:
                        created_at = parsedate_to_datetime(pub_date)
                        if created_at.tzinfo is None:
                            created_at = created_at.replace(tzinfo=timezone.utc)
                    except (ValueError, TypeError):
                        pass

                desc_clean = re.sub(r"<[^>]+>", "", desc).strip()

                items.append({
                    "title": title,
                    "description": desc_clean,
                    "link": link,
                    "guid": guid or link,
                    "query": query,
                    "created_at": created_at,
                })
        except ET.ParseError as e:
            logger.warning("Failed to parse Upwork RSS: %s", e)
        return items
