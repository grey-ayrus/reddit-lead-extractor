from __future__ import annotations

from datetime import datetime, timezone
from typing import Any

from config import settings


def score_lead(parsed: dict[str, Any]) -> int:
    """Calculate a 0-100 lead score based on weighted factors.
    Severe negative keywords apply a large penalty (80+ points);
    mild negative keywords apply 15 points each. Comment count
    also reduces the score for highly competitive leads."""
    negative_flags = parsed.get("negative_flags", [])
    neg_penalty = 0
    if negative_flags:
        SEVERE_FLAGS = {"unpaid", "no pay", "free work", "spec work", "for exposure", "volunteer"}
        severe_count = sum(1 for f in negative_flags if f.lower() in SEVERE_FLAGS)
        mild_count = len(negative_flags) - severe_count
        if severe_count > 0:
            neg_penalty = 80 + (severe_count - 1) * 10
        else:
            neg_penalty = mild_count * 15

    weights = settings.scoring_weights
    score = 0

    if parsed.get("budget_min") is not None or parsed.get("budget_max") is not None:
        score += weights.get("has_budget", 25)

        bmin = parsed.get("budget_min") or 0
        bmax = parsed.get("budget_max") or bmin
        effective = max(bmin, bmax)
        if 20 <= effective <= 5000:
            score += weights.get("budget_range", 15)
        elif effective > 5000:
            score += weights.get("budget_range", 15) // 2

    has_contact = any([
        parsed.get("contact_email"),
        parsed.get("contact_discord"),
        parsed.get("contact_other"),
    ])
    if has_contact:
        score += weights.get("has_contact", 20)

    created_at = parsed.get("created_at")
    if created_at:
        if isinstance(created_at, datetime):
            age_hours = (datetime.now(timezone.utc) - created_at).total_seconds() / 3600
        else:
            age_hours = 999
        recency_weight = weights.get("recency", 15)
        if age_hours < 6:
            score += recency_weight
        elif age_hours < 24:
            score += int(recency_weight * 0.75)
        elif age_hours < 72:
            score += int(recency_weight * 0.5)
        elif age_hours < 168:
            score += int(recency_weight * 0.25)

    skills = parsed.get("skills", [])
    if skills:
        relevance_weight = weights.get("keyword_relevance", 15)
        skill_count = len(skills)
        if skill_count >= 3:
            score += relevance_weight
        elif skill_count == 2:
            score += int(relevance_weight * 0.7)
        elif skill_count == 1:
            score += int(relevance_weight * 0.4)

    karma = parsed.get("author_karma", 0)
    age_days = parsed.get("author_age_days", 0)
    rep_weight = weights.get("author_reputation", 10)
    if karma > 1000 and age_days > 90:
        score += rep_weight
    elif karma > 100 and age_days > 30:
        score += int(rep_weight * 0.6)
    elif karma > 10:
        score += int(rep_weight * 0.3)

    comment_count = parsed.get("num_comments", 0)
    if isinstance(comment_count, int) and comment_count > 0:
        if comment_count >= 50:
            score -= 20
        elif comment_count >= 25:
            score -= 12
        elif comment_count >= 10:
            score -= 5

    score = max(0, score - neg_penalty)
    return min(100, score)
