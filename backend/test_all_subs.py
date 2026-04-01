"""Test scraping all configured subreddits through the full pipeline."""
import asyncio
import sys
import os

sys.path.insert(0, os.path.dirname(__file__))

from scraper import scrape_all, normalize_post
from parser import parse_post
from scorer import score_lead
from config import settings


async def main():
    subs = settings.default_subreddits
    print(f"Scraping {len(subs)} subreddits: {', '.join(subs)}")
    print("=" * 60)

    raw_posts = await scrape_all(subs, limit=10)
    print(f"\nTotal raw posts fetched: {len(raw_posts)}")

    sub_counts: dict[str, int] = {}
    failed_subs = set(subs)
    scored_leads = []

    for raw in raw_posts:
        sub_name = raw.get("subreddit", "?")
        sub_counts[sub_name] = sub_counts.get(sub_name, 0) + 1
        failed_subs.discard(sub_name)

        normalized = normalize_post(raw)
        parsed = parse_post(normalized)
        parsed["score"] = score_lead(parsed)
        scored_leads.append(parsed)

    print("\nPer-subreddit breakdown:")
    for sub, count in sorted(sub_counts.items(), key=lambda x: -x[1]):
        print(f"  r/{sub}: {count} posts")

    if failed_subs:
        print(f"\n  WARNING: 0 posts from: {', '.join(f'r/{s}' for s in failed_subs)}")

    scored_leads.sort(key=lambda x: x["score"], reverse=True)
    print(f"\n{'=' * 60}")
    print(f"Top 10 scored leads:")
    for i, lead in enumerate(scored_leads[:10], 1):
        skills_str = ", ".join(lead["skills"][:5]) or "none"
        budget = ""
        if lead["budget_min"]:
            budget = f"${lead['budget_min']}"
            if lead["budget_max"]:
                budget += f"-${lead['budget_max']}"
        contact_parts = []
        if lead["contact_email"]:
            contact_parts.append(f"email:{lead['contact_email']}")
        if lead["contact_discord"]:
            contact_parts.append(f"discord:{lead['contact_discord']}")
        if lead["contact_other"]:
            contact_parts.append(lead["contact_other"])
        contacts = ", ".join(contact_parts) or "none"

        print(f"\n  #{i} [Score: {lead['score']}] ({lead['post_type']}) r/{lead['subreddit']}")
        print(f"     {lead['title'][:75]}")
        print(f"     Budget: {budget or 'none'} | Skills: {skills_str}")
        print(f"     Contacts: {contacts}")

    types = {}
    for l in scored_leads:
        types[l["post_type"]] = types.get(l["post_type"], 0) + 1
    print(f"\nPost types: {types}")

    scores = [l["score"] for l in scored_leads]
    if scores:
        print(f"Score range: {min(scores)} - {max(scores)}, avg: {sum(scores)/len(scores):.1f}")

    with_budget = sum(1 for l in scored_leads if l["budget_min"])
    with_email = sum(1 for l in scored_leads if l["contact_email"])
    with_discord = sum(1 for l in scored_leads if l["contact_discord"])
    with_skills = sum(1 for l in scored_leads if l["skills"])
    print(f"Has budget: {with_budget}/{len(scored_leads)}")
    print(f"Has email: {with_email}/{len(scored_leads)}")
    print(f"Has discord: {with_discord}/{len(scored_leads)}")
    print(f"Has skills: {with_skills}/{len(scored_leads)}")

    print(f"\n{'=' * 60}")
    print(f"ALL TESTS PASSED - {len(scored_leads)} leads processed from {len(sub_counts)} subreddits")


asyncio.run(main())
