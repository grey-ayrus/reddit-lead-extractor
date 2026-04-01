import pytest
import sys
import os
from datetime import datetime, timezone, timedelta

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))

from scorer import score_lead


class TestScoreLead:
    def test_maximum_score_lead(self):
        lead = {
            "budget_min": 50.0,
            "budget_max": 200.0,
            "contact_email": "dev@example.com",
            "contact_discord": None,
            "contact_other": None,
            "created_at": datetime.now(timezone.utc),
            "skills": ["python", "react", "aws"],
            "author_karma": 5000,
            "author_age_days": 365,
        }
        score = score_lead(lead)
        assert score == 100

    def test_minimum_score_lead(self):
        lead = {
            "budget_min": None,
            "budget_max": None,
            "contact_email": None,
            "contact_discord": None,
            "contact_other": None,
            "created_at": datetime.now(timezone.utc) - timedelta(days=30),
            "skills": [],
            "author_karma": 0,
            "author_age_days": 0,
        }
        score = score_lead(lead)
        assert score == 0

    def test_budget_adds_score(self):
        base = {
            "budget_min": None, "budget_max": None,
            "contact_email": None, "contact_discord": None, "contact_other": None,
            "created_at": datetime.now(timezone.utc) - timedelta(days=30),
            "skills": [], "author_karma": 0, "author_age_days": 0,
        }
        without_budget = score_lead(base)
        with_budget = score_lead({**base, "budget_min": 100.0, "budget_max": 500.0})
        assert with_budget > without_budget

    def test_contact_info_adds_score(self):
        base = {
            "budget_min": None, "budget_max": None,
            "contact_email": None, "contact_discord": None, "contact_other": None,
            "created_at": datetime.now(timezone.utc) - timedelta(days=30),
            "skills": [], "author_karma": 0, "author_age_days": 0,
        }
        without = score_lead(base)
        with_contact = score_lead({**base, "contact_email": "a@b.com"})
        assert with_contact > without

    def test_recency_matters(self):
        base = {
            "budget_min": None, "budget_max": None,
            "contact_email": None, "contact_discord": None, "contact_other": None,
            "skills": [], "author_karma": 0, "author_age_days": 0,
        }
        recent = score_lead({**base, "created_at": datetime.now(timezone.utc)})
        old = score_lead({**base, "created_at": datetime.now(timezone.utc) - timedelta(days=14)})
        assert recent > old

    def test_score_clamped_to_100(self):
        lead = {
            "budget_min": 100.0, "budget_max": 500.0,
            "contact_email": "a@b.com", "contact_discord": "user#1234",
            "contact_other": "telegram:@user",
            "created_at": datetime.now(timezone.utc),
            "skills": ["python", "react", "aws", "docker"],
            "author_karma": 50000, "author_age_days": 1000,
        }
        assert score_lead(lead) <= 100

    def test_score_never_negative(self):
        lead = {
            "budget_min": None, "budget_max": None,
            "contact_email": None, "contact_discord": None, "contact_other": None,
            "created_at": None,
            "skills": [], "author_karma": 0, "author_age_days": 0,
        }
        assert score_lead(lead) >= 0
