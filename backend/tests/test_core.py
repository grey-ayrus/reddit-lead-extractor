import pytest
from datetime import datetime, timezone, timedelta

import sys
import os
sys.path.insert(0, os.path.join(os.path.dirname(__file__), '..'))

from scorer import score_lead
from parser import parse_post, extract_budget, extract_contacts, extract_skills, detect_negative_keywords, classify_post_type, extract_geo
from dedup import compute_content_hash


class TestScorer:
    def test_empty_lead_scores_zero(self):
        result = score_lead({})
        assert result == 0

    def test_lead_with_budget_gets_points(self):
        result = score_lead({"budget_min": 500, "budget_max": 1000})
        assert result >= 25

    def test_lead_with_contact_gets_points(self):
        result = score_lead({"contact_email": "test@example.com"})
        assert result >= 20

    def test_lead_with_skills_gets_points(self):
        result = score_lead({"skills": ["python", "react", "node"]})
        assert result >= 15

    def test_recent_lead_gets_full_recency(self):
        result = score_lead({"created_at": datetime.now(timezone.utc) - timedelta(hours=2)})
        assert result >= 15

    def test_old_lead_gets_less_recency(self):
        recent = score_lead({"created_at": datetime.now(timezone.utc) - timedelta(hours=2)})
        old = score_lead({"created_at": datetime.now(timezone.utc) - timedelta(days=10)})
        assert recent > old

    def test_high_karma_author_gets_points(self):
        result = score_lead({"author_karma": 5000, "author_age_days": 365})
        assert result >= 10

    def test_perfect_lead_near_max(self):
        result = score_lead({
            "budget_min": 500,
            "budget_max": 2000,
            "contact_email": "test@example.com",
            "created_at": datetime.now(timezone.utc) - timedelta(hours=1),
            "skills": ["python", "react", "typescript"],
            "author_karma": 5000,
            "author_age_days": 365,
        })
        assert result >= 80
        assert result <= 100

    def test_max_score_capped_at_100(self):
        result = score_lead({
            "budget_min": 100, "budget_max": 3000,
            "contact_email": "a@b.com", "contact_discord": "user#1234",
            "created_at": datetime.now(timezone.utc),
            "skills": ["a", "b", "c", "d"],
            "author_karma": 10000, "author_age_days": 500,
        })
        assert result <= 100

    def test_negative_flags_severe_heavy_penalty(self):
        score_clean = score_lead({"budget_min": 500, "contact_email": "a@b.com"})
        score_flagged = score_lead({"budget_min": 500, "contact_email": "a@b.com", "negative_flags": ["unpaid"]})
        assert score_flagged < score_clean
        assert score_flagged <= 20

    def test_negative_flags_mild_moderate_penalty(self):
        score_clean = score_lead({"budget_min": 500, "contact_email": "a@b.com"})
        score_flagged = score_lead({"budget_min": 500, "contact_email": "a@b.com", "negative_flags": ["crypto"]})
        assert score_flagged < score_clean

    def test_many_comments_penalty(self):
        base = score_lead({"budget_min": 500, "num_comments": 0})
        competitive = score_lead({"budget_min": 500, "num_comments": 60})
        assert competitive < base


class TestParser:
    def test_extract_budget_range(self):
        bmin, bmax = extract_budget("Budget: $500 - $1000")
        assert bmin == 500
        assert bmax == 1000

    def test_extract_budget_single(self):
        bmin, bmax = extract_budget("Paying $200 fixed")
        assert bmin == 200

    def test_extract_budget_hourly(self):
        bmin, bmax = extract_budget("$50/hr")
        assert bmin == 50

    def test_extract_budget_none(self):
        bmin, bmax = extract_budget("No budget mentioned here")
        assert bmin is None
        assert bmax is None

    def test_extract_contacts_email(self):
        contacts = extract_contacts("Contact me at dev@example.com for details")
        assert contacts["contact_email"] == "dev@example.com"

    def test_extract_contacts_discord(self):
        contacts = extract_contacts("Discord user: myuser#1234")
        assert contacts["contact_discord"] is not None

    def test_extract_skills(self):
        from config import settings
        skills = extract_skills("Looking for a Python and React developer with experience in aws and docker")
        assert "python" in skills
        assert "react" in skills
        if "aws" in [k.lower() for k in settings.default_keywords]:
            assert "aws" in skills

    def test_extract_skills_finds_configured_keywords(self):
        from config import settings
        text = " ".join(settings.default_keywords[:5])
        skills = extract_skills(text)
        assert len(skills) > 0

    def test_detect_negative_keywords(self):
        flags = detect_negative_keywords("This is an unpaid internship, equity only deal")
        assert "unpaid" in flags
        assert "equity only" in flags

    def test_detect_negative_keywords_clean(self):
        flags = detect_negative_keywords("Looking for a Python developer, $500 budget")
        assert len(flags) == 0

    def test_classify_hiring(self):
        result = classify_post_type("[Hiring] Need a React developer", "", None)
        assert result == "hiring"

    def test_classify_for_hire(self):
        result = classify_post_type("[For Hire] Experienced Python dev", "", None)
        assert result == "for_hire"

    def test_extract_geo_us(self):
        region, tz = extract_geo("US only, EST timezone required")
        assert region == "US"

    def test_extract_geo_eu(self):
        region, tz = extract_geo("Must be based in Europe")
        assert region == "EU"

    def test_parse_post_full(self):
        normalized = {
            "reddit_id": "abc123",
            "title": "[Hiring] Need Python Developer $500-$1000",
            "body": "Looking for someone experienced in Python, React. Budget $500-$1000. Contact: dev@test.com. Discord: user#1234. US only, EST timezone preferred.",
            "url": "https://reddit.com/r/forhire/abc123",
            "subreddit": "forhire",
            "author": "testuser",
            "flair": "Hiring",
            "created_at": datetime.now(timezone.utc),
            "author_karma": 1000,
            "author_age_days": 365,
            "source_type": "post",
            "num_comments": 5,
        }
        result = parse_post(normalized)
        assert result["budget_min"] == 500
        assert result["budget_max"] == 1000
        assert result["post_type"] == "hiring"
        assert "python" in result["skills"]
        assert result["contact_email"] == "dev@test.com"
        assert result["geo_region"] == "US"


class TestDedup:
    def test_same_content_same_hash(self):
        h1 = compute_content_hash("Title A", "Body text", "author1")
        h2 = compute_content_hash("Title A", "Body text", "author1")
        assert h1 == h2

    def test_different_content_different_hash(self):
        h1 = compute_content_hash("Title A", "Body text", "author1")
        h2 = compute_content_hash("Title B", "Different body", "author2")
        assert h1 != h2

    def test_hash_is_string(self):
        h = compute_content_hash("Test", "test", "user")
        assert isinstance(h, str)
        assert len(h) > 0
