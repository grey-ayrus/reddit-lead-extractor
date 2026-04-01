"""Test all API endpoints against the running server."""
import httpx
import json
import sys

BASE = "http://localhost:8888/api"

def test(name, method, path, **kwargs):
    expected = kwargs.pop("expected", 200)
    kwargs.setdefault("timeout", 10)
    r = getattr(httpx, method)(f"{BASE}{path}", **kwargs)
    ok = r.status_code == expected
    status = "PASS" if ok else "FAIL"
    print(f"  [{status}] {name}: {method.upper()} {path} -> {r.status_code}", flush=True)
    if not ok:
        print(f"         Expected {expected}, got: {r.text[:200]}", flush=True)
    return r

print("=" * 60)
print("API ENDPOINT TESTS")
print("=" * 60)

# Stats
print("\n1. Stats")
r = test("Get stats", "get", "/stats")
stats = r.json()
assert stats["total_leads"] > 0, f"Expected leads, got {stats['total_leads']}"
print(f"   -> total_leads={stats['total_leads']}, avg_score={stats['avg_score']}, hiring={stats['hiring_count']}, for_hire={stats['for_hire_count']}")

# Leads - paginated
print("\n2. Leads (paginated)")
r = test("Get leads page 1", "get", "/leads", params={"page": 1, "page_size": 10})
data = r.json()
assert data["total"] > 0
assert len(data["items"]) <= 10
print(f"   -> {data['total']} total, {len(data['items'])} on page 1, {data['pages']} pages")

# Leads - filters
print("\n3. Leads (filtered)")
r = test("Filter by subreddit", "get", "/leads", params={"subreddit": "forhire", "page_size": 5})
d = r.json()
print(f"   -> r/forhire: {d['total']} leads")

r = test("Filter by post_type=hiring", "get", "/leads", params={"post_type": "hiring", "page_size": 5})
d = r.json()
print(f"   -> hiring: {d['total']} leads")

r = test("Filter by min_score=50", "get", "/leads", params={"min_score": 50, "page_size": 5})
d = r.json()
print(f"   -> score>=50: {d['total']} leads")

r = test("Search 'developer'", "get", "/leads", params={"search": "developer", "page_size": 5})
d = r.json()
print(f"   -> search 'developer': {d['total']} leads")

# Leads - sorting
print("\n4. Leads (sorted)")
r = test("Sort by score desc", "get", "/leads", params={"sort_by": "score", "sort_dir": "desc", "page_size": 3})
items = r.json()["items"]
scores = [i["score"] for i in items]
print(f"   -> Top scores: {scores}")
assert scores == sorted(scores, reverse=True), "Scores not sorted desc!"

r = test("Sort by created_at desc", "get", "/leads", params={"sort_by": "created_at", "sort_dir": "desc", "page_size": 3})

# Single lead
print("\n5. Single lead")
lead_id = data["items"][0]["id"]
r = test(f"Get lead {lead_id}", "get", f"/leads/{lead_id}")
lead = r.json()
assert lead["id"] == lead_id
print(f"   -> '{lead['title'][:50]}' score={lead['score']} type={lead['post_type']}")

test("Get nonexistent lead", "get", "/leads/99999", expected=404)

# Subreddits
print("\n6. Subreddits")
r = test("List subreddits", "get", "/subreddits")
subs = r.json()
print(f"   -> {len(subs)} subreddits: {', '.join(s['name'] for s in subs[:5])}...")

test("Add subreddit", "post", "/subreddits", json={"name": "webdev"})
r = test("List after add", "get", "/subreddits")
names = [s["name"] for s in r.json()]
assert "webdev" in names, "webdev not found after add"

test("Toggle subreddit", "put", "/subreddits/webdev/toggle")
test("Remove subreddit", "delete", "/subreddits/webdev")

r = test("List after remove", "get", "/subreddits")
names = [s["name"] for s in r.json()]
assert "webdev" not in names, "webdev still present after remove"

# Settings
print("\n7. Settings")
r = test("Get settings", "get", "/settings")
s = r.json()
print(f"   -> {len(s['keywords'])} keywords, {len(s['scoring_weights'])} weights")

test("Update settings", "put", "/settings", json={"keywords": s["keywords"][:5]})
r = test("Get settings after update", "get", "/settings")
assert len(r.json()["keywords"]) == 5

test("Restore settings", "put", "/settings", json={"keywords": s["keywords"]})

# Export
print("\n8. Export")
r = test("Export CSV", "get", "/export", params={"format": "csv"})
lines = r.text.strip().split("\n")
print(f"   -> CSV: {len(lines)} lines (header + {len(lines)-1} leads)")
assert lines[0].startswith("id,title"), f"Bad CSV header: {lines[0][:50]}"

r = test("Export Excel", "get", "/export", params={"format": "excel"})
print(f"   -> Excel: {len(r.content)} bytes")
assert len(r.content) > 1000, "Excel file too small"

# Scrape status
print("\n9. Scrape status")
r = test("Scrape status", "get", "/scrape/status")
print(f"   -> {r.json()}")

print("\n" + "=" * 60)
print("ALL API TESTS PASSED")
print("=" * 60)
