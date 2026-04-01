import pytest
import sys
import os
from datetime import datetime, timezone

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))

from scraper import normalize_post


class TestNormalizePost:
    def test_basic_normalization(self):
        raw = {
            "id": "abc123",
            "title": "Test Post",
            "selftext": "Body content here",
            "author": "testuser",
            "subreddit": "forhire",
            "permalink": "/r/forhire/comments/abc123/test/",
            "link_flair_text": "Hiring",
            "created_utc": 1700000000,
            "author_karma": 500,
            "author_created_utc": 1600000000,
        }
        result = normalize_post(raw)
        assert result["reddit_id"] == "abc123"
        assert result["title"] == "Test Post"
        assert result["body"] == "Body content here"
        assert result["author"] == "testuser"
        assert result["url"].startswith("https://www.reddit.com")
        assert result["flair"] == "Hiring"
        assert isinstance(result["created_at"], datetime)
        assert result["author_karma"] == 500
        assert result["author_age_days"] > 0

    def test_deleted_author(self):
        raw = {
            "id": "x",
            "title": "T",
            "selftext": "",
            "author": "[deleted]",
            "subreddit": "test",
            "permalink": "/r/test/x",
            "link_flair_text": None,
            "created_utc": 0,
            "author_karma": 0,
            "author_created_utc": 0,
        }
        result = normalize_post(raw)
        assert result["author"] == "[deleted]"
        assert result["author_age_days"] == 0

    def test_missing_fields_use_defaults(self):
        result = normalize_post({})
        assert result["reddit_id"] == ""
        assert result["title"] == ""
        assert result["body"] == ""
        assert result["author"] == "[deleted]"
