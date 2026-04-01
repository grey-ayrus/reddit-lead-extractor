import pytest
import sys
import os

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))

from parser import extract_budget, extract_contacts, extract_skills, classify_post_type, parse_post


class TestExtractBudget:
    def test_range_with_dollars(self):
        assert extract_budget("Budget: $50 - $100/hr") == (50.0, 100.0)

    def test_single_dollar_amount(self):
        bmin, bmax = extract_budget("I'll pay $500 fixed")
        assert bmin == 500.0

    def test_budget_keyword(self):
        bmin, bmax = extract_budget("budget: 200-500")
        assert bmin == 200.0
        assert bmax == 500.0

    def test_usd_suffix(self):
        bmin, bmax = extract_budget("Paying 150 USD for the job")
        assert bmin == 150.0

    def test_no_budget(self):
        assert extract_budget("Looking for a developer") == (None, None)

    def test_comma_separated_numbers(self):
        bmin, bmax = extract_budget("Budget: $1,500 - $3,000")
        assert bmin == 1500.0
        assert bmax == 3000.0


class TestExtractContacts:
    def test_email(self):
        result = extract_contacts("Contact me at dev@example.com for details")
        assert result["contact_email"] == "dev@example.com"

    def test_discord(self):
        result = extract_contacts("Discord: cooluser#1234")
        assert result["contact_discord"] == "cooluser#1234"

    def test_discord_username(self):
        result = extract_contacts("Discord username: testuser")
        assert result["contact_discord"] == "testuser"

    def test_telegram(self):
        result = extract_contacts("Reach me on t.me/myusername")
        assert result["contact_other"] is not None
        assert "telegram" in result["contact_other"]

    def test_twitter(self):
        result = extract_contacts("DM me on twitter.com/devhandle")
        assert result["contact_other"] is not None
        assert "twitter" in result["contact_other"]

    def test_no_contacts(self):
        result = extract_contacts("Just a plain post with no contact info")
        assert result["contact_email"] is None
        assert result["contact_discord"] is None
        assert result["contact_other"] is None


class TestExtractSkills:
    def test_common_skills(self):
        skills = extract_skills("We need a Python and React developer with AWS experience")
        assert "python" in skills
        assert "react" in skills
        assert "aws" in skills

    def test_short_keywords_word_boundary(self):
        skills = extract_skills("We use SQL and CSS for our project")
        assert "sql" in skills
        assert "css" in skills

    def test_no_false_positives_for_short_keywords(self):
        skills = extract_skills("We classify animals and cars")
        assert "css" not in skills

    def test_no_skills(self):
        assert extract_skills("General help needed") == []


class TestClassifyPostType:
    def test_hiring_flair(self):
        assert classify_post_type("Need a dev", "", "Hiring") == "hiring"

    def test_for_hire_flair(self):
        assert classify_post_type("Available dev", "", "For Hire") == "for_hire"

    def test_hiring_tag_in_title(self):
        assert classify_post_type("[Hiring] React developer needed", "", None) == "hiring"

    def test_for_hire_tag_in_title(self):
        assert classify_post_type("[For Hire] Full stack developer", "", None) == "for_hire"

    def test_unknown_when_ambiguous(self):
        assert classify_post_type("Discussion about jobs", "General chat", None) == "unknown"


class TestParsePost:
    def test_full_parse(self):
        normalized = {
            "reddit_id": "abc123",
            "title": "[Hiring] Need a Python developer $50/hr",
            "body": "We need someone with Django experience. Contact: dev@test.com",
            "author": "testuser",
            "subreddit": "forhire",
            "url": "https://reddit.com/r/forhire/abc123",
            "flair": "Hiring",
            "created_at": None,
            "author_karma": 500,
            "author_age_days": 90,
        }
        result = parse_post(normalized)
        assert result["post_type"] == "hiring"
        assert result["budget_min"] == 50.0
        assert result["contact_email"] == "dev@test.com"
        assert "python" in result["skills"]
        assert "django" in result["skills"]
