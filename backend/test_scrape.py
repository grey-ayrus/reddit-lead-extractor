import httpx
import json

url = "https://www.reddit.com/r/forhire/new.json"
headers = {"User-Agent": "LeadExtractor/1.0 (by /u/leadbot)"}
try:
    r = httpx.get(url, params={"limit": 3, "raw_json": 1}, headers=headers, timeout=30.0, follow_redirects=True, verify=False)
    print("Status:", r.status_code)
    data = r.json()
    children = data.get("data", {}).get("children", [])
    print("Posts found:", len(children))
    for c in children:
        p = c["data"]
        kind = c.get("kind", "?")
        title = p.get("title", "")[:80]
        author = p.get("author", "?")
        flair = p.get("link_flair_text", "none")
        body_len = len(p.get("selftext", ""))
        print(f"  [{kind}] {title}")
        print(f"       author={author} flair={flair} body_len={body_len}")
    if not children:
        print("Raw response:", json.dumps(data)[:500])
except Exception as e:
    print("Error:", type(e).__name__, e)
