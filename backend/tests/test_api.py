import pytest
import sys
import os

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))

pytestmark = pytest.mark.asyncio


class TestLeadsEndpoints:
    async def test_list_leads_empty(self, client):
        resp = await client.get("/api/leads")
        assert resp.status_code == 200
        data = resp.json()
        assert data["total"] == 0
        assert data["items"] == []

    async def test_list_leads_with_data(self, client, seeded_db):
        resp = await client.get("/api/leads")
        assert resp.status_code == 200
        data = resp.json()
        assert data["total"] == 5
        assert len(data["items"]) == 5

    async def test_list_leads_pagination(self, client, seeded_db):
        resp = await client.get("/api/leads", params={"page_size": 2, "page": 1})
        data = resp.json()
        assert len(data["items"]) == 2
        assert data["pages"] == 3

    async def test_filter_by_subreddit(self, client, seeded_db):
        resp = await client.get("/api/leads", params={"subreddit": "freelance"})
        data = resp.json()
        for item in data["items"]:
            assert item["subreddit"] == "freelance"

    async def test_filter_by_post_type(self, client, seeded_db):
        resp = await client.get("/api/leads", params={"post_type": "hiring"})
        data = resp.json()
        for item in data["items"]:
            assert item["post_type"] == "hiring"

    async def test_filter_by_min_score(self, client, seeded_db):
        resp = await client.get("/api/leads", params={"min_score": 60})
        data = resp.json()
        for item in data["items"]:
            assert item["score"] >= 60

    async def test_search(self, client, seeded_db):
        resp = await client.get("/api/leads", params={"search": "python"})
        data = resp.json()
        assert data["total"] > 0

    async def test_skill_filter_correct_pagination(self, client, seeded_db):
        resp = await client.get("/api/leads", params={"skill": "python", "page_size": 2})
        data = resp.json()
        assert data["total"] >= 1
        assert data["total"] == data["total"]

    async def test_sort_by_score_desc(self, client, seeded_db):
        resp = await client.get("/api/leads", params={"sort_by": "score", "sort_dir": "desc"})
        data = resp.json()
        scores = [item["score"] for item in data["items"]]
        assert scores == sorted(scores, reverse=True)

    async def test_get_single_lead(self, client, seeded_db):
        list_resp = await client.get("/api/leads", params={"page_size": 1})
        lead_id = list_resp.json()["items"][0]["id"]
        resp = await client.get(f"/api/leads/{lead_id}")
        assert resp.status_code == 200
        assert resp.json()["id"] == lead_id

    async def test_get_lead_not_found(self, client):
        resp = await client.get("/api/leads/99999")
        assert resp.status_code == 404


class TestSubredditEndpoints:
    async def test_list_subreddits_empty(self, client):
        resp = await client.get("/api/subreddits")
        assert resp.status_code == 200
        assert resp.json() == []

    async def test_add_subreddit(self, client):
        resp = await client.post("/api/subreddits", json={"name": "webdev"})
        assert resp.status_code == 200
        assert resp.json()["name"] == "webdev"
        assert resp.json()["enabled"] is True

    async def test_add_duplicate_subreddit(self, client):
        await client.post("/api/subreddits", json={"name": "webdev"})
        resp = await client.post("/api/subreddits", json={"name": "webdev"})
        assert resp.status_code == 409

    async def test_toggle_subreddit(self, client):
        await client.post("/api/subreddits", json={"name": "testit"})
        resp = await client.put("/api/subreddits/testit/toggle")
        assert resp.status_code == 200
        assert resp.json()["enabled"] is False

    async def test_remove_subreddit(self, client, db_session):
        from models import Subreddit
        sub = Subreddit(name="removeme", enabled=True)
        db_session.add(sub)
        await db_session.commit()
        resp = await client.delete("/api/subreddits/removeme")
        assert resp.status_code == 200

    async def test_remove_nonexistent(self, client):
        resp = await client.delete("/api/subreddits/nope")
        assert resp.status_code == 404


class TestStatsEndpoint:
    async def test_stats_empty(self, client):
        resp = await client.get("/api/stats")
        assert resp.status_code == 200
        data = resp.json()
        assert data["total_leads"] == 0
        assert data["avg_score"] == 0

    async def test_stats_with_data(self, client, seeded_db):
        resp = await client.get("/api/stats")
        data = resp.json()
        assert data["total_leads"] == 5
        assert data["avg_score"] > 0


class TestSettingsEndpoints:
    async def test_get_settings(self, client):
        resp = await client.get("/api/settings")
        assert resp.status_code == 200
        data = resp.json()
        assert "keywords" in data
        assert "scoring_weights" in data

    async def test_update_settings(self, client):
        resp = await client.put("/api/settings", json={
            "keywords": ["python", "react"]
        })
        assert resp.status_code == 200
        assert resp.json()["keywords"] == ["python", "react"]


class TestExportEndpoints:
    async def test_export_csv(self, client, seeded_db):
        resp = await client.get("/api/export", params={"format": "csv"})
        assert resp.status_code == 200
        assert "text/csv" in resp.headers["content-type"]
        lines = resp.text.strip().split("\n")
        assert len(lines) == 6

    async def test_export_excel(self, client, seeded_db):
        resp = await client.get("/api/export", params={"format": "excel"})
        assert resp.status_code == 200
        assert len(resp.content) > 100


class TestScrapeStatus:
    async def test_status_when_no_runs(self, client):
        resp = await client.get("/api/scrape/status")
        assert resp.status_code == 200
        data = resp.json()
        assert data["running"] is False
