import httpx
import json
import asyncio
import sys
import os

sys.path.insert(0, os.path.dirname(__file__))

from parser import parse_post, extract_budget, extract_contacts, extract_skills, classify_post_type
from scorer import score_lead
from scraper import normalize_post

url = "https://www.reddit.com/r/forhire/new.json"
headers = {"User-Agent": "LeadExtractor/1.0 (by /u/leadbot)"}

r = httpx.get(url, params={"limit": 10, "raw_json": 1}, headers=headers, timeout=30.0, follow_redirects=True, verify=False)
data = r.json()
children = data.get("data", {}).get("children", [])

print(f"=== FULL PIPELINE TEST: {len(children)} posts from r/forhire ===\n")

for c in children:
    raw = c["data"]
    raw_post = {
        "id": raw.get("id", ""),
        "title": raw.get("title", ""),
        "selftext": raw.get("selftext", ""),
        "author": raw.get("author", "[deleted]"),
        "subreddit": "forhire",
        "permalink": raw.get("permalink", ""),
        "link_flair_text": raw.get("link_flair_text"),
        "created_utc": raw.get("created_utc", 0),
        "author_karma": 0,
        "author_created_utc": 0,
    }

    normalized = normalize_post(raw_post)
    parsed = parse_post(normalized)
    parsed["score"] = score_lead(parsed)

    print(f"TITLE: {parsed['title'][:70]}")
    print(f"  Type: {parsed['post_type']} | Score: {parsed['score']}")
    print(f"  Budget: ${parsed['budget_min'] or '?'} - ${parsed['budget_max'] or '?'}")
    print(f"  Email: {parsed['contact_email'] or 'none'}")
    print(f"  Discord: {parsed['contact_discord'] or 'none'}")
    print(f"  Other: {parsed['contact_other'] or 'none'}")
    print(f"  Skills: {', '.join(parsed['skills'][:8]) or 'none'}")
    print()

print("=== PIPELINE OK ===")
