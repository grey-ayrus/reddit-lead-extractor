from __future__ import annotations

import asyncio
import json
import logging
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from contextlib import asynccontextmanager

from fastapi import FastAPI, Depends, Query, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import Response
from pydantic import BaseModel
from sqlalchemy import select, func, desc, cast, String
from sqlalchemy.ext.asyncio import AsyncSession

from config import settings
from database import init_db, get_session, async_session
from models import Lead, Subreddit, ScrapeRun, PlatformSource, SavedFilter
from scraper import scrape_all, normalize_post
from platforms.registry import get_scraper, get_all_scrapers, available_platforms
from parser import parse_post
from scorer import score_lead
from exporter import export_csv, export_excel
from dedup import compute_content_hash
from notifier import notify_high_score_leads
from scheduler import start_scheduler, stop_scheduler, is_scheduler_running
try:
    from llm_engine import (
        parse_user_query,
        synthesize_results,
        analyze_lead as llm_analyze_lead,
        generate_smart_score,
        generate_scrape_config,
    )
    _HAS_LLM = True
except ImportError:
    _HAS_LLM = False

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger(__name__)

# --- Persisted Settings ---

SETTINGS_FILE = Path(__file__).parent / "user_settings.json"


def _load_persisted_settings() -> dict[str, Any]:
    if SETTINGS_FILE.exists():
        try:
            return json.loads(SETTINGS_FILE.read_text("utf-8"))
        except (json.JSONDecodeError, OSError):
            pass
    return {
        "keywords": list(settings.default_keywords),
        "scoring_weights": dict(settings.scoring_weights),
    }


def _save_persisted_settings(data: dict[str, Any]) -> None:
    try:
        SETTINGS_FILE.write_text(json.dumps(data, indent=2), "utf-8")
    except OSError as e:
        logger.error("Failed to persist settings: %s", e)


_custom_settings = _load_persisted_settings()
settings.default_keywords = _custom_settings["keywords"]
settings.scoring_weights = _custom_settings["scoring_weights"]
if "negative_keywords" in _custom_settings:
    settings.negative_keywords = _custom_settings["negative_keywords"]
if "user_timezone" in _custom_settings:
    settings.user_timezone = _custom_settings["user_timezone"]


@asynccontextmanager
async def lifespan(application: FastAPI):
    await init_db()
    async with async_session() as session:
        stale = await session.execute(
            select(ScrapeRun).where(ScrapeRun.status == "running")
        )
        for run in stale.scalars().all():
            run.status = "failed"
            run.progress = "Interrupted by server restart"
            run.finished_at = datetime.now(timezone.utc)
        await session.commit()
    yield


app = FastAPI(title="Reddit Lead Extractor", version="2.0.0", lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173", "http://localhost:5174", "http://localhost:5175", "http://127.0.0.1:5173"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/api/health")
async def health_check(session: AsyncSession = Depends(get_session)):
    try:
        from sqlalchemy import text

        await session.execute(text("SELECT 1"))
        db_ok = True
    except Exception:
        db_ok = False

    return {
        "status": "healthy" if db_ok else "degraded",
        "database": "connected" if db_ok else "disconnected",
        "llm": "configured" if (_HAS_LLM and settings.groq_api_key) else "not_configured",
        "version": "2.0.0",
        "platforms": available_platforms(),
    }


# --- Schemas ---

class LeadOut(BaseModel):
    id: int
    title: str
    body: str
    author: str
    subreddit: str
    url: str
    flair: str | None
    reddit_id: str
    budget_min: float | None
    budget_max: float | None
    contact_email: str | None
    contact_discord: str | None
    contact_other: str | None
    skills: list[str]
    negative_flags: list[str]
    geo_region: str | None
    geo_timezone: str | None
    score: int
    post_type: str
    source_platform: str
    author_karma: int
    author_age_days: int
    num_comments: int
    status: str
    bookmarked: bool
    notes: str | None
    source_type: str
    duplicate_of: int | None
    created_at: datetime
    scraped_at: datetime

    model_config = {"from_attributes": True}


class LeadStatusUpdate(BaseModel):
    status: str | None = None
    bookmarked: bool | None = None
    notes: str | None = None


class SubredditOut(BaseModel):
    id: int
    name: str
    enabled: bool
    last_scraped: datetime | None

    model_config = {"from_attributes": True}


class SubredditCreate(BaseModel):
    name: str


class StatsOut(BaseModel):
    total_leads: int
    avg_score: float
    hiring_count: int
    for_hire_count: int
    bookmarked_count: int
    contacted_count: int
    top_subreddits: list[dict[str, Any]]
    recent_scrapes: list[dict[str, Any]]
    platform_breakdown: list[dict[str, Any]] = []
    total_scrapes: int = 0
    total_leads_scraped: int = 0


class SettingsOut(BaseModel):
    keywords: list[str]
    negative_keywords: list[str]
    scoring_weights: dict[str, int]
    user_timezone: str
    scrape_interval_minutes: int
    scrape_enabled: bool
    scrape_limit_per_source: int
    discord_webhook_url: str
    crm_webhook_url: str
    notify_min_score: int
    email_to: str


class SettingsUpdate(BaseModel):
    keywords: list[str] | None = None
    negative_keywords: list[str] | None = None
    scoring_weights: dict[str, int] | None = None
    user_timezone: str | None = None
    scrape_interval_minutes: int | None = None
    scrape_enabled: bool | None = None
    scrape_limit_per_source: int | None = None
    discord_webhook_url: str | None = None
    crm_webhook_url: str | None = None
    notify_min_score: int | None = None
    email_to: str | None = None


class ScrapeStatusOut(BaseModel):
    running: bool
    progress: str
    run_id: int | None
    trigger: str | None = None
    platforms_scraped: str | None = None
    leads_found: int | None = None


class SchedulerStatus(BaseModel):
    running: bool
    interval_minutes: int
    enabled: bool


class PaginatedLeads(BaseModel):
    items: list[LeadOut]
    total: int
    page: int
    page_size: int
    pages: int


class AnalyticsOut(BaseModel):
    leads_over_time: list[dict[str, Any]]
    score_distribution: list[dict[str, Any]]
    type_breakdown: list[dict[str, Any]]
    subreddit_breakdown: list[dict[str, Any]]
    scrape_history: list[dict[str, Any]]
    status_breakdown: list[dict[str, Any]]


class SavedFilterOut(BaseModel):
    id: int
    name: str
    filters: dict[str, Any]
    created_at: datetime
    is_default: bool
    model_config = {"from_attributes": True}


class SavedFilterCreate(BaseModel):
    name: str
    filters: dict[str, Any]


# --- Saved Filters ---

@app.get("/api/filters/saved", response_model=list[SavedFilterOut])
async def list_saved_filters(session: AsyncSession = Depends(get_session)):
    result = await session.execute(
        select(SavedFilter).order_by(desc(SavedFilter.is_default), SavedFilter.name)
    )
    return [SavedFilterOut.model_validate(f) for f in result.scalars().all()]


@app.post("/api/filters/saved", response_model=SavedFilterOut)
async def create_saved_filter(body: SavedFilterCreate, session: AsyncSession = Depends(get_session)):
    sf = SavedFilter(name=body.name.strip(), filters=body.filters)
    session.add(sf)
    await session.commit()
    await session.refresh(sf)
    return SavedFilterOut.model_validate(sf)


@app.delete("/api/filters/saved/{filter_id}")
async def delete_saved_filter(filter_id: int, session: AsyncSession = Depends(get_session)):
    result = await session.execute(select(SavedFilter).where(SavedFilter.id == filter_id))
    sf = result.scalar_one_or_none()
    if not sf:
        raise HTTPException(404, "Saved filter not found")
    await session.delete(sf)
    await session.commit()
    return {"message": f"Filter '{sf.name}' deleted"}


@app.put("/api/filters/saved/{filter_id}/default")
async def toggle_default_filter(filter_id: int, session: AsyncSession = Depends(get_session)):
    result = await session.execute(select(SavedFilter).where(SavedFilter.id == filter_id))
    sf = result.scalar_one_or_none()
    if not sf:
        raise HTTPException(404, "Saved filter not found")
    new_default = not sf.is_default
    if new_default:
        all_filters = await session.execute(select(SavedFilter).where(SavedFilter.is_default == True))
        for other in all_filters.scalars().all():
            other.is_default = False
    sf.is_default = new_default
    await session.commit()
    return {"id": sf.id, "is_default": sf.is_default}


# --- Leads ---

@app.get("/api/leads", response_model=PaginatedLeads)
async def list_leads(
    page: int = Query(1, ge=1),
    page_size: int = Query(25, ge=1, le=100),
    subreddit: str | None = None,
    post_type: str | None = None,
    min_score: int | None = None,
    max_score: int | None = None,
    min_budget: float | None = None,
    max_budget: float | None = None,
    skill: str | None = None,
    search: str | None = None,
    sort_by: str = "score",
    sort_dir: str = "desc",
    status: str | None = None,
    bookmarked: bool | None = None,
    source_type: str | None = None,
    source_platform: str | None = None,
    geo_region: str | None = None,
    hide_flagged: bool = False,
    hide_duplicates: bool = True,
    session: AsyncSession = Depends(get_session),
):
    q = select(Lead)
    count_q = select(func.count(Lead.id))

    if hide_duplicates:
        q = q.where(Lead.duplicate_of.is_(None))
        count_q = count_q.where(Lead.duplicate_of.is_(None))
    if subreddit:
        q = q.where(Lead.subreddit == subreddit)
        count_q = count_q.where(Lead.subreddit == subreddit)
    if post_type:
        q = q.where(Lead.post_type == post_type)
        count_q = count_q.where(Lead.post_type == post_type)
    if min_score is not None:
        q = q.where(Lead.score >= min_score)
        count_q = count_q.where(Lead.score >= min_score)
    if max_score is not None:
        q = q.where(Lead.score <= max_score)
        count_q = count_q.where(Lead.score <= max_score)
    if min_budget is not None:
        q = q.where(Lead.budget_max >= min_budget)
        count_q = count_q.where(Lead.budget_max >= min_budget)
    if max_budget is not None:
        q = q.where(Lead.budget_min <= max_budget)
        count_q = count_q.where(Lead.budget_min <= max_budget)
    if search:
        like = f"%{search}%"
        q = q.where(Lead.title.ilike(like) | Lead.body.ilike(like))
        count_q = count_q.where(Lead.title.ilike(like) | Lead.body.ilike(like))
    if status:
        q = q.where(Lead.status == status)
        count_q = count_q.where(Lead.status == status)
    if bookmarked is not None:
        q = q.where(Lead.bookmarked == bookmarked)
        count_q = count_q.where(Lead.bookmarked == bookmarked)
    if source_type:
        q = q.where(Lead.source_type == source_type)
        count_q = count_q.where(Lead.source_type == source_type)
    if source_platform:
        q = q.where(Lead.source_platform == source_platform)
        count_q = count_q.where(Lead.source_platform == source_platform)
    if geo_region:
        q = q.where(Lead.geo_region == geo_region)
        count_q = count_q.where(Lead.geo_region == geo_region)
    if hide_flagged:
        empty_flags = cast(Lead.negative_flags, String).in_(["[]", "null"])
        q = q.where(empty_flags | Lead.negative_flags.is_(None))
        count_q = count_q.where(empty_flags | Lead.negative_flags.is_(None))

    if skill:
        skill_pattern = f'%"{skill.lower()}"%'
        skill_filter = cast(func.lower(Lead.skills), String).like(skill_pattern)
        q = q.where(skill_filter)
        count_q = count_q.where(skill_filter)

    ALLOWED_SORT_COLS = {"score", "created_at", "scraped_at", "budget_min", "budget_max", "title", "author", "subreddit", "post_type", "status"}
    if sort_by not in ALLOWED_SORT_COLS:
        sort_by = "score"
    sort_col = getattr(Lead, sort_by, Lead.score)
    if sort_dir == "asc":
        q = q.order_by(sort_col.asc())
    else:
        q = q.order_by(sort_col.desc())

    total_result = await session.execute(count_q)
    total = total_result.scalar() or 0

    offset = (page - 1) * page_size
    q = q.offset(offset).limit(page_size)
    result = await session.execute(q)
    leads = result.scalars().all()

    pages = max(1, (total + page_size - 1) // page_size)

    return PaginatedLeads(
        items=[LeadOut.model_validate(l) for l in leads],
        total=total,
        page=page,
        page_size=page_size,
        pages=pages,
    )


@app.delete("/api/leads/bulk")
async def bulk_delete_leads(
    platform: str | None = Query(default=None),
    status: str | None = Query(default=None),
    min_score: int | None = Query(default=None),
    max_score: int | None = Query(default=None),
    session: AsyncSession = Depends(get_session),
):
    from sqlalchemy import delete as sql_delete

    q = sql_delete(Lead)
    conditions = []
    if platform:
        conditions.append(Lead.source_platform == platform)
    if status:
        conditions.append(Lead.status == status)
    if min_score is not None:
        conditions.append(Lead.score >= min_score)
    if max_score is not None:
        conditions.append(Lead.score <= max_score)

    if not conditions:
        raise HTTPException(400, "At least one filter required for bulk delete")

    for cond in conditions:
        q = q.where(cond)

    result = await session.execute(q)
    await session.commit()
    return {"deleted": result.rowcount}


@app.get("/api/leads/count-by-platform")
async def leads_count_by_platform(session: AsyncSession = Depends(get_session)):
    r = await session.execute(
        select(Lead.source_platform, func.count(Lead.id).label("count"))
        .where(Lead.duplicate_of.is_(None))
        .group_by(Lead.source_platform)
    )
    return {row[0] or "reddit": row[1] for row in r.all()}


@app.get("/api/leads/{lead_id}", response_model=LeadOut)
async def get_lead(lead_id: int, session: AsyncSession = Depends(get_session)):
    result = await session.execute(select(Lead).where(Lead.id == lead_id))
    lead = result.scalar_one_or_none()
    if not lead:
        raise HTTPException(404, "Lead not found")
    return LeadOut.model_validate(lead)


@app.patch("/api/leads/{lead_id}", response_model=LeadOut)
async def update_lead_status(lead_id: int, body: LeadStatusUpdate, session: AsyncSession = Depends(get_session)):
    result = await session.execute(select(Lead).where(Lead.id == lead_id))
    lead = result.scalar_one_or_none()
    if not lead:
        raise HTTPException(404, "Lead not found")

    if body.status is not None:
        if body.status not in ("new", "contacted", "interested", "archived"):
            raise HTTPException(400, "Invalid status. Must be: new, contacted, interested, archived")
        lead.status = body.status
    if body.bookmarked is not None:
        lead.bookmarked = body.bookmarked
    if body.notes is not None:
        lead.notes = body.notes

    await session.commit()
    await session.refresh(lead)
    return LeadOut.model_validate(lead)


@app.post("/api/leads/{lead_id}/bookmark", response_model=LeadOut)
async def toggle_bookmark(lead_id: int, session: AsyncSession = Depends(get_session)):
    result = await session.execute(select(Lead).where(Lead.id == lead_id))
    lead = result.scalar_one_or_none()
    if not lead:
        raise HTTPException(404, "Lead not found")
    lead.bookmarked = not lead.bookmarked
    await session.commit()
    await session.refresh(lead)
    return LeadOut.model_validate(lead)


@app.post("/api/leads/{id}/export")
async def export_lead_to_crm(id: int, session: AsyncSession = Depends(get_session)):
    import httpx
    if not settings.crm_webhook_url:
        raise HTTPException(400, "CRM Webhook URL not configured")
    
    result = await session.execute(select(Lead).where(Lead.id == id))
    lead = result.scalar_one_or_none()
    if not lead:
        raise HTTPException(404, "Lead not found")
        
    lead_data = LeadOut.model_validate(lead).model_dump(mode="json")
    try:
        async with httpx.AsyncClient() as client:
            resp = await client.post(settings.crm_webhook_url, json=lead_data, timeout=10.0)
            resp.raise_for_status()
        return {"success": True, "message": "Lead exported to CRM"}
    except Exception as e:
        logger.error("Failed to export lead to CRM: %s", e)
        raise HTTPException(500, f"Failed to export: {str(e)}")


# --- Scraping ---

async def _ingest_raw_posts(
    session: AsyncSession,
    raw_posts: list[dict[str, Any]],
    scraper_obj,
    existing_hashes: set[str],
) -> tuple[int, int, int, list[dict[str, Any]]]:
    """Normalize, parse, score, dedup, and insert a batch of raw posts.
    Returns (new_count, dup_count, comment_count, new_leads_data)."""
    new_count = dup_count = comment_count = 0
    new_leads_data: list[dict[str, Any]] = []

    for raw in raw_posts:
        normalized = scraper_obj.normalize(raw)

        existing = await session.execute(
            select(Lead).where(Lead.reddit_id == normalized["reddit_id"])
        )
        if existing.scalar_one_or_none():
            continue

        parsed = parse_post(normalized)
        parsed["score"] = score_lead(parsed)
        parsed["source_platform"] = normalized.get("source_platform", "reddit")

        content_hash = compute_content_hash(
            parsed["title"], parsed["body"], parsed["author"]
        )
        parsed["content_hash"] = content_hash

        if content_hash in existing_hashes:
            hash_match = await session.execute(
                select(Lead).where(Lead.content_hash == content_hash).limit(1)
            )
            original = hash_match.scalar_one_or_none()
            if original:
                parsed["duplicate_of"] = original.id
                dup_count += 1

        existing_hashes.add(content_hash)

        if parsed.get("source_type") == "comment":
            comment_count += 1

        lead = Lead(**parsed)
        session.add(lead)
        new_count += 1
        new_leads_data.append(parsed)

    return new_count, dup_count, comment_count, new_leads_data


async def _scrape_platform(
    platform_name: str,
    scraper,
    queries: list[str],
    scrape_limit: int,
) -> tuple[str, list[dict[str, Any]], str | None]:
    """Scrape a single platform. Returns (platform_name, raw_posts, error)."""
    try:
        raw = await scraper.scrape(queries, limit=scrape_limit)
        return platform_name, raw, None
    except Exception as e:
        logger.error("Platform %s scrape failed: %s", platform_name, e)
        return platform_name, [], str(e)


async def _update_progress(sf, run_id: int, progress: str):
    """Write live progress to the ScrapeRun row so the frontend can poll it."""
    try:
        async with sf() as sess:
            r = await sess.execute(select(ScrapeRun).where(ScrapeRun.id == run_id))
            run = r.scalar_one_or_none()
            if run:
                run.progress = progress
                await sess.commit()
    except Exception:
        pass


async def _run_scrape(sf, trigger: str = "manual", limit: int | None = None):
    scrape_limit = limit if limit is not None else settings.scrape_limit_per_source

    # Phase 1: Create run record and read config (short session)
    async with sf() as session:
        run = ScrapeRun(status="running", trigger=trigger, progress="Preparing...")
        session.add(run)
        await session.commit()
        await session.refresh(run)
        run_id = run.id

        existing_hashes_r = await session.execute(
            select(Lead.content_hash).where(Lead.content_hash.isnot(None))
        )
        existing_hashes = {r[0] for r in existing_hashes_r.all()}

        sub_result = await session.execute(select(Subreddit).where(Subreddit.enabled == True))
        sub_names = [s.name for s in sub_result.scalars().all()]
        sub_ids = [s.id for s in (await session.execute(select(Subreddit).where(Subreddit.enabled == True))).scalars().all()]

        ps_result = await session.execute(
            select(PlatformSource).where(PlatformSource.enabled == True)
        )
        platform_sources_list = ps_result.scalars().all()

        sources_by_platform: dict[str, list[str]] = {}
        source_ids_by_platform: dict[str, list[int]] = {}
        for ps in platform_sources_list:
            sources_by_platform.setdefault(ps.platform, []).append(ps.query)
            source_ids_by_platform.setdefault(ps.platform, []).append(ps.id)

    if not sub_names and not platform_sources_list:
        await _update_progress(sf, run_id, "No sources configured")
        async with sf() as session:
            r = await session.execute(select(ScrapeRun).where(ScrapeRun.id == run_id))
            run = r.scalar_one()
            run.status = "failed"
            run.progress = "No sources configured"
            run.finished_at = datetime.now(timezone.utc)
            await session.commit()
        return

    try:
        # Phase 2: Build and run parallel scrape tasks (no DB session held)
        tasks: list[asyncio.Task] = []
        task_names: list[str] = []

        if sub_names:
            async def _scrape_reddit():
                raw = await scrape_all(sub_names, limit=scrape_limit)
                return "reddit", raw, None

            tasks.append(asyncio.create_task(_scrape_reddit()))
            task_names.append("reddit")

        for plat_name, queries in sources_by_platform.items():
            scraper = get_scraper(plat_name)
            if not scraper:
                logger.warning("No scraper registered for platform: %s", plat_name)
                continue
            tasks.append(asyncio.create_task(
                _scrape_platform(plat_name, scraper, queries, scrape_limit)
            ))
            task_names.append(plat_name)

        all_platform_names = list(task_names)
        progress_msg = f"Scraping {len(tasks)} platforms in parallel: {', '.join(all_platform_names)}..."
        await _update_progress(sf, run_id, progress_msg)

        results = await asyncio.gather(*tasks, return_exceptions=True)

        # Phase 3: Ingest results (short sessions per platform)
        total_new = total_dup = total_comments = 0
        all_new_leads: list[dict[str, Any]] = []
        platforms_used: list[str] = []
        platform_results: dict[str, str] = {}

        for i, result in enumerate(results):
            plat = all_platform_names[i] if i < len(all_platform_names) else f"unknown_{i}"

            if isinstance(result, Exception):
                logger.error("Platform %s raised exception: %s", plat, result)
                platform_results[plat] = f"error: {result}"
                continue

            plat_name_res, raw_posts, err = result
            if err:
                platform_results[plat_name_res] = f"error: {err}"
                continue

            platforms_used.append(plat_name_res)

            scraper_obj = get_scraper(plat_name_res)
            if plat_name_res == "reddit":
                scraper_obj = get_scraper("reddit")

            if not scraper_obj:
                continue

            async with sf() as session:
                n, d, c, leads = await _ingest_raw_posts(
                    session, raw_posts, scraper_obj, existing_hashes
                )
                total_new += n
                total_dup += d
                total_comments += c
                all_new_leads.extend(leads)
                platform_results[plat_name_res] = f"{n} new, {d} dups"

                now_ts = datetime.now(timezone.utc)
                if plat_name_res == "reddit":
                    for sid in sub_ids:
                        sr = await session.execute(select(Subreddit).where(Subreddit.id == sid))
                        s = sr.scalar_one_or_none()
                        if s:
                            s.last_scraped = now_ts
                else:
                    for psid in source_ids_by_platform.get(plat_name_res, []):
                        psr = await session.execute(select(PlatformSource).where(PlatformSource.id == psid))
                        ps_rec = psr.scalar_one_or_none()
                        if ps_rec:
                            ps_rec.last_scraped = now_ts

                await session.commit()

            progress_parts = []
            for pn in all_platform_names:
                if pn in platform_results:
                    progress_parts.append(f"{pn}: {platform_results[pn]}")
                else:
                    progress_parts.append(f"{pn}: pending")
            await _update_progress(sf, run_id, " | ".join(progress_parts))

        # Phase 4: Finalize (short session)
        summary_parts = [f"{p}: {platform_results.get(p, 'skipped')}" for p in all_platform_names]
        async with sf() as session:
            r = await session.execute(select(ScrapeRun).where(ScrapeRun.id == run_id))
            run = r.scalar_one()
            run.leads_found = total_new
            run.duplicates_found = total_dup
            run.comments_scraped = total_comments
            run.platforms_scraped = ",".join(platforms_used)
            run.finished_at = datetime.now(timezone.utc)
            run.status = "completed"
            run.progress = f"Done! {total_new} new leads, {total_dup} dups | {' | '.join(summary_parts)}"
            await session.commit()

        logger.info(
            "Parallel scrape completed: %d new, %d comments, %d dups from [%s]",
            total_new, total_comments, total_dup, ", ".join(platforms_used),
        )

        if all_new_leads:
            try:
                await notify_high_score_leads(all_new_leads)
            except Exception as e:
                logger.error("Notification failed: %s", e)

    except Exception as e:
        logger.exception("Scrape failed")
        async with sf() as session:
            r = await session.execute(select(ScrapeRun).where(ScrapeRun.id == run_id))
            run = r.scalar_one_or_none()
            if run:
                run.status = "failed"
                run.progress = f"Failed: {e}"
                run.finished_at = datetime.now(timezone.utc)
                await session.commit()


@app.post("/api/scrape")
async def trigger_scrape(
    limit: int = Query(default=0, ge=0, le=500),
    session: AsyncSession = Depends(get_session),
):
    active = await session.execute(
        select(ScrapeRun).where(ScrapeRun.status == "running").limit(1)
    )
    if active.scalars().first():
        raise HTTPException(409, "Scrape already in progress")

    effective_limit = limit if limit > 0 else None
    task = asyncio.create_task(_run_scrape(async_session, limit=effective_limit))
    task.add_done_callback(lambda t: logger.error("Scrape task error: %s", t.exception()) if t.exception() else None)
    return {
        "message": "Scrape started",
        "limit": effective_limit or settings.scrape_limit_per_source,
    }


@app.get("/api/scrape/status", response_model=ScrapeStatusOut)
async def scrape_status(session: AsyncSession = Depends(get_session)):
    result = await session.execute(
        select(ScrapeRun).order_by(desc(ScrapeRun.started_at)).limit(1)
    )
    run = result.scalar_one_or_none()

    if not run:
        return ScrapeStatusOut(running=False, progress="", run_id=None)

    progress = run.progress or ""
    if not progress:
        if run.status == "running":
            progress = "Scraping..."
        elif run.status == "completed":
            progress = f"Done! {run.leads_found} new leads ({run.comments_scraped} comments, {run.duplicates_found} dups)."
        elif run.status == "failed":
            progress = "Scrape failed"

    return ScrapeStatusOut(
        running=run.status == "running",
        progress=progress,
        run_id=run.id,
        trigger=run.trigger,
        platforms_scraped=run.platforms_scraped or None,
        leads_found=run.leads_found,
    )


# --- Scheduler ---

@app.post("/api/scheduler/start", response_model=SchedulerStatus)
async def start_scheduled_scraping():
    start_scheduler(_run_scrape, async_session)
    return SchedulerStatus(
        running=is_scheduler_running(),
        interval_minutes=settings.scrape_interval_minutes,
        enabled=settings.scrape_enabled,
    )


@app.post("/api/scheduler/stop", response_model=SchedulerStatus)
async def stop_scheduled_scraping():
    stop_scheduler()
    return SchedulerStatus(
        running=is_scheduler_running(),
        interval_minutes=settings.scrape_interval_minutes,
        enabled=False,
    )


@app.get("/api/scheduler/status", response_model=SchedulerStatus)
async def scheduler_status():
    return SchedulerStatus(
        running=is_scheduler_running(),
        interval_minutes=settings.scrape_interval_minutes,
        enabled=settings.scrape_enabled,
    )


# --- Stats ---

@app.get("/api/stats", response_model=StatsOut)
async def get_stats(session: AsyncSession = Depends(get_session)):
    total_r = await session.execute(select(func.count(Lead.id)).where(Lead.duplicate_of.is_(None)))
    total = total_r.scalar() or 0

    avg_r = await session.execute(select(func.avg(Lead.score)).where(Lead.duplicate_of.is_(None)))
    avg_score = round(avg_r.scalar() or 0, 1)

    hiring_r = await session.execute(
        select(func.count(Lead.id)).where(Lead.post_type == "hiring", Lead.duplicate_of.is_(None))
    )
    hiring = hiring_r.scalar() or 0

    fh_r = await session.execute(
        select(func.count(Lead.id)).where(Lead.post_type == "for_hire", Lead.duplicate_of.is_(None))
    )
    for_hire = fh_r.scalar() or 0

    bm_r = await session.execute(select(func.count(Lead.id)).where(Lead.bookmarked == True))
    bookmarked = bm_r.scalar() or 0

    ct_r = await session.execute(select(func.count(Lead.id)).where(Lead.status == "contacted"))
    contacted = ct_r.scalar() or 0

    top_sub_r = await session.execute(
        select(Lead.subreddit, func.count(Lead.id).label("count"))
        .where(Lead.duplicate_of.is_(None))
        .group_by(Lead.subreddit)
        .order_by(desc("count"))
        .limit(5)
    )
    top_subs = [{"name": r[0], "count": r[1]} for r in top_sub_r.all()]

    recent_r = await session.execute(
        select(ScrapeRun).order_by(desc(ScrapeRun.started_at)).limit(10)
    )
    recent = []
    for r in recent_r.scalars().all():
        duration_s = None
        if r.finished_at and r.started_at:
            duration_s = int((r.finished_at - r.started_at).total_seconds())
        recent.append({
            "id": r.id,
            "started_at": str(r.started_at),
            "status": r.status,
            "leads_found": r.leads_found,
            "duplicates_found": r.duplicates_found,
            "comments_scraped": r.comments_scraped,
            "trigger": r.trigger,
            "platforms_scraped": r.platforms_scraped or "",
            "progress": r.progress or "",
            "duration_seconds": duration_s,
        })

    plat_r = await session.execute(
        select(Lead.source_platform, func.count(Lead.id).label("count"))
        .where(Lead.duplicate_of.is_(None))
        .group_by(Lead.source_platform)
        .order_by(desc("count"))
    )
    platform_breakdown = [{"platform": r[0] or "reddit", "count": r[1]} for r in plat_r.all()]

    scrape_totals_r = await session.execute(
        select(func.count(ScrapeRun.id), func.sum(ScrapeRun.leads_found))
        .where(ScrapeRun.status == "completed")
    )
    scrape_row = scrape_totals_r.one()

    return StatsOut(
        total_leads=total,
        avg_score=avg_score,
        hiring_count=hiring,
        for_hire_count=for_hire,
        bookmarked_count=bookmarked,
        contacted_count=contacted,
        top_subreddits=top_subs,
        recent_scrapes=recent,
        platform_breakdown=platform_breakdown,
        total_scrapes=scrape_row[0] or 0,
        total_leads_scraped=scrape_row[1] or 0,
    )


# --- Analytics ---

@app.get("/api/analytics", response_model=AnalyticsOut)
async def get_analytics(session: AsyncSession = Depends(get_session)):
    lot_r = await session.execute(
        select(
            func.date(Lead.scraped_at).label("date"),
            func.count(Lead.id).label("count"),
        )
        .where(Lead.duplicate_of.is_(None))
        .group_by(func.date(Lead.scraped_at))
        .order_by(func.date(Lead.scraped_at))
        .limit(30)
    )
    leads_over_time = [{"date": str(r[0]), "count": r[1]} for r in lot_r.all()]

    from sqlalchemy import case
    sd_ranges = [(0, 19), (20, 39), (40, 59), (60, 79), (80, 100)]
    score_cases = [
        func.sum(case((Lead.score.between(lo, hi), 1), else_=0)).label(f"r_{lo}_{hi}")
        for lo, hi in sd_ranges
    ]
    sd_result = await session.execute(
        select(*score_cases).where(Lead.duplicate_of.is_(None))
    )
    sd_row = sd_result.one()
    score_dist = [
        {"range": f"{lo}-{hi}", "count": getattr(sd_row, f"r_{lo}_{hi}", 0) or 0}
        for lo, hi in sd_ranges
    ]

    tb_r = await session.execute(
        select(Lead.post_type, func.count(Lead.id).label("count"))
        .where(Lead.duplicate_of.is_(None))
        .group_by(Lead.post_type)
    )
    type_breakdown = [{"type": r[0], "count": r[1]} for r in tb_r.all()]

    sb_r = await session.execute(
        select(Lead.subreddit, func.count(Lead.id).label("count"))
        .where(Lead.duplicate_of.is_(None))
        .group_by(Lead.subreddit)
        .order_by(desc("count"))
        .limit(10)
    )
    subreddit_breakdown = [{"subreddit": r[0], "count": r[1]} for r in sb_r.all()]

    sh_r = await session.execute(
        select(ScrapeRun).order_by(desc(ScrapeRun.started_at)).limit(20)
    )
    scrape_history = [{
        "id": r.id,
        "date": str(r.started_at),
        "leads_found": r.leads_found,
        "duplicates": r.duplicates_found,
        "comments": r.comments_scraped,
        "trigger": r.trigger,
    } for r in sh_r.scalars().all()]

    stb_r = await session.execute(
        select(Lead.status, func.count(Lead.id).label("count"))
        .group_by(Lead.status)
    )
    status_breakdown = [{"status": r[0], "count": r[1]} for r in stb_r.all()]

    return AnalyticsOut(
        leads_over_time=leads_over_time,
        score_distribution=score_dist,
        type_breakdown=type_breakdown,
        subreddit_breakdown=subreddit_breakdown,
        scrape_history=scrape_history,
        status_breakdown=status_breakdown,
    )


# --- Keyword Trends ---

class SkillTrendPoint(BaseModel):
    date: str
    skill: str
    count: int


@app.get("/api/analytics/skill-trends")
async def skill_trends(
    skills: str = Query("react,python,typescript,vue,next.js"),
    days: int = Query(30, ge=7, le=90),
    session: AsyncSession = Depends(get_session),
):
    """Returns daily mention counts for the requested skills over the last N days."""
    from datetime import timedelta
    cutoff = datetime.now(timezone.utc) - timedelta(days=days)
    skill_list = [s.strip().lower() for s in skills.split(",") if s.strip()]

    result_all = await session.execute(
        select(Lead.skills, func.date(Lead.created_at).label("date"))
        .where(Lead.created_at >= cutoff, Lead.duplicate_of.is_(None))
        .order_by("date")
    )
    rows = result_all.all()

    from collections import defaultdict
    trend_data: dict[str, dict[str, int]] = defaultdict(lambda: defaultdict(int))

    for skill_json, date_val in rows:
        if not skill_json:
            continue
        post_skills_lower = [s.lower() for s in skill_json] if isinstance(skill_json, list) else []
        date_str = str(date_val)
        for tracked in skill_list:
            if tracked in post_skills_lower:
                trend_data[tracked][date_str] += 1

    points: list[dict[str, Any]] = []
    for sk in skill_list:
        for date_str, cnt in sorted(trend_data[sk].items()):
            points.append({"date": date_str, "skill": sk, "count": cnt})

    return points


# --- Posting Heatmap ---

@app.get("/api/analytics/posting-heatmap")
async def posting_heatmap(
    min_budget: float = Query(0),
    days: int = Query(60, ge=7, le=180),
    session: AsyncSession = Depends(get_session),
):
    """Returns hour-of-day x day-of-week heatmap data for posts with budget >= min_budget."""
    from datetime import timedelta
    from sqlalchemy import extract

    cutoff = datetime.now(timezone.utc) - timedelta(days=days)

    q = select(Lead.created_at).where(
        Lead.created_at >= cutoff,
        Lead.post_type == "hiring",
        Lead.duplicate_of.is_(None),
    )
    if min_budget > 0:
        q = q.where(Lead.budget_max >= min_budget)

    result = await session.execute(q)
    timestamps = [r[0] for r in result.all()]

    heatmap: dict[str, int] = {}
    for ts in timestamps:
        if not ts:
            continue
        dow = ts.strftime("%a")
        hour = ts.hour
        key = f"{dow}_{hour}"
        heatmap[key] = heatmap.get(key, 0) + 1

    day_order = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]
    grid = []
    for day in day_order:
        for hour in range(24):
            grid.append({
                "day": day,
                "hour": hour,
                "count": heatmap.get(f"{day}_{hour}", 0),
            })

    return grid


# --- Platforms ---

class PlatformSourceOut(BaseModel):
    id: int
    platform: str
    query: str
    enabled: bool
    last_scraped: datetime | None

    model_config = {"from_attributes": True}


class PlatformSourceCreate(BaseModel):
    platform: str
    query: str


class PlatformStatusOut(BaseModel):
    platforms: list[str]
    sources: list[PlatformSourceOut]
    config_status: dict[str, Any]


@app.get("/api/platforms", response_model=PlatformStatusOut)
async def list_platforms_status(session: AsyncSession = Depends(get_session)):
    result = await session.execute(
        select(PlatformSource).order_by(PlatformSource.platform, PlatformSource.query)
    )
    sources = result.scalars().all()

    config_status = {
        "twitter": {
            "configured": bool(settings.twitter_bearer_token),
            "method": "api" if settings.twitter_bearer_token else ("nitter" if settings.nitter_url else "none"),
        },
        "hackernews": {"configured": True, "method": "firebase_api"},
        "upwork": {"configured": True, "method": "rss"},
        "reddit": {"configured": True, "method": "praw" if settings.reddit_client_id else "json"},
    }

    return PlatformStatusOut(
        platforms=available_platforms(),
        sources=[PlatformSourceOut.model_validate(s) for s in sources],
        config_status=config_status,
    )


@app.post("/api/platforms/sources", response_model=PlatformSourceOut)
async def add_platform_source(body: PlatformSourceCreate, session: AsyncSession = Depends(get_session)):
    if body.platform not in available_platforms():
        raise HTTPException(400, f"Unknown platform: {body.platform}. Available: {available_platforms()}")

    existing = await session.execute(
        select(PlatformSource).where(
            PlatformSource.platform == body.platform,
            PlatformSource.query == body.query,
        )
    )
    if existing.scalar_one_or_none():
        raise HTTPException(409, f"Source '{body.query}' already exists for {body.platform}")

    ps = PlatformSource(platform=body.platform, query=body.query.strip(), enabled=True)
    session.add(ps)
    await session.commit()
    await session.refresh(ps)
    return PlatformSourceOut.model_validate(ps)


@app.delete("/api/platforms/sources/{source_id}")
async def remove_platform_source(source_id: int, session: AsyncSession = Depends(get_session)):
    result = await session.execute(select(PlatformSource).where(PlatformSource.id == source_id))
    ps = result.scalar_one_or_none()
    if not ps:
        raise HTTPException(404, "Source not found")
    await session.delete(ps)
    await session.commit()
    return {"message": f"Removed {ps.platform} source: {ps.query}"}


@app.put("/api/platforms/sources/{source_id}/toggle")
async def toggle_platform_source(source_id: int, session: AsyncSession = Depends(get_session)):
    result = await session.execute(select(PlatformSource).where(PlatformSource.id == source_id))
    ps = result.scalar_one_or_none()
    if not ps:
        raise HTTPException(404, "Source not found")
    ps.enabled = not ps.enabled
    await session.commit()
    return {"id": ps.id, "platform": ps.platform, "query": ps.query, "enabled": ps.enabled}


# --- Export ---

@app.get("/api/export")
async def export_leads(
    format: str = Query("csv", pattern="^(csv|excel)$"),
    source_platform: str | None = Query(default=None),
    post_type: str | None = Query(default=None),
    min_score: int | None = Query(default=None),
    max_score: int | None = Query(default=None),
    status: str | None = Query(default=None),
    session: AsyncSession = Depends(get_session),
):
    q = select(Lead).where(Lead.duplicate_of.is_(None))
    if source_platform:
        q = q.where(Lead.source_platform == source_platform)
    if post_type:
        q = q.where(Lead.post_type == post_type)
    if min_score is not None:
        q = q.where(Lead.score >= min_score)
    if max_score is not None:
        q = q.where(Lead.score <= max_score)
    if status:
        q = q.where(Lead.status == status)
    q = q.order_by(desc(Lead.score))

    result = await session.execute(q)
    leads = result.scalars().all()

    if format == "excel":
        data = export_excel(leads)
        return Response(
            content=data,
            media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
            headers={"Content-Disposition": "attachment; filename=leads.xlsx"},
        )

    data = export_csv(leads)
    return Response(
        content=data,
        media_type="text/csv",
        headers={"Content-Disposition": "attachment; filename=leads.csv"},
    )


# --- Subreddits ---

@app.get("/api/subreddits", response_model=list[SubredditOut])
async def list_subreddits(session: AsyncSession = Depends(get_session)):
    result = await session.execute(select(Subreddit).order_by(Subreddit.name))
    return [SubredditOut.model_validate(s) for s in result.scalars().all()]


@app.post("/api/subreddits", response_model=SubredditOut)
async def add_subreddit(body: SubredditCreate, session: AsyncSession = Depends(get_session)):
    name = body.name.strip().lstrip("r/")
    existing = await session.execute(select(Subreddit).where(Subreddit.name == name))
    if existing.scalar_one_or_none():
        raise HTTPException(409, f"r/{name} already exists")
    sub = Subreddit(name=name, enabled=True)
    session.add(sub)
    await session.commit()
    await session.refresh(sub)
    return SubredditOut.model_validate(sub)


@app.delete("/api/subreddits/{name}")
async def remove_subreddit(name: str, session: AsyncSession = Depends(get_session)):
    result = await session.execute(select(Subreddit).where(Subreddit.name == name))
    sub = result.scalar_one_or_none()
    if not sub:
        raise HTTPException(404, f"r/{name} not found")
    await session.delete(sub)
    await session.commit()
    return {"message": f"r/{name} removed"}


@app.put("/api/subreddits/{name}/toggle")
async def toggle_subreddit(name: str, session: AsyncSession = Depends(get_session)):
    result = await session.execute(select(Subreddit).where(Subreddit.name == name))
    sub = result.scalar_one_or_none()
    if not sub:
        raise HTTPException(404, f"r/{name} not found")
    sub.enabled = not sub.enabled
    await session.commit()
    return {"name": sub.name, "enabled": sub.enabled}


# --- Settings ---

def _settings_response() -> SettingsOut:
    return SettingsOut(
        keywords=_custom_settings.get("keywords", list(settings.default_keywords)),
        scoring_weights=_custom_settings.get("scoring_weights", dict(settings.scoring_weights)),
        negative_keywords=settings.negative_keywords,
        user_timezone=settings.user_timezone,
        scrape_interval_minutes=settings.scrape_interval_minutes,
        scrape_enabled=settings.scrape_enabled,
        scrape_limit_per_source=settings.scrape_limit_per_source,
        discord_webhook_url=settings.discord_webhook_url,
        crm_webhook_url=settings.crm_webhook_url,
        notify_min_score=settings.notify_min_score,
        email_to=settings.email_to,
    )


@app.get("/api/settings", response_model=SettingsOut)
async def get_settings():
    return _settings_response()


@app.put("/api/settings", response_model=SettingsOut)
async def update_settings(body: SettingsUpdate):
    if body.keywords is not None:
        _custom_settings["keywords"] = body.keywords
        settings.default_keywords = body.keywords
    if body.negative_keywords is not None:
        settings.negative_keywords = body.negative_keywords
        _custom_settings["negative_keywords"] = body.negative_keywords
    if body.scoring_weights is not None:
        _custom_settings["scoring_weights"] = body.scoring_weights
        settings.scoring_weights = body.scoring_weights
    if body.user_timezone is not None:
        settings.user_timezone = body.user_timezone
        _custom_settings["user_timezone"] = body.user_timezone
    if body.scrape_interval_minutes is not None:
        settings.scrape_interval_minutes = body.scrape_interval_minutes
        _custom_settings["scrape_interval_minutes"] = body.scrape_interval_minutes
    if body.scrape_enabled is not None:
        settings.scrape_enabled = body.scrape_enabled
        _custom_settings["scrape_enabled"] = body.scrape_enabled
    if body.scrape_limit_per_source is not None:
        settings.scrape_limit_per_source = max(1, min(body.scrape_limit_per_source, 500))
        _custom_settings["scrape_limit_per_source"] = settings.scrape_limit_per_source
    if body.discord_webhook_url is not None:
        settings.discord_webhook_url = body.discord_webhook_url
        _custom_settings["discord_webhook_url"] = body.discord_webhook_url
    if body.crm_webhook_url is not None:
        settings.crm_webhook_url = body.crm_webhook_url
        _custom_settings["crm_webhook_url"] = body.crm_webhook_url
    if body.notify_min_score is not None:
        settings.notify_min_score = body.notify_min_score
        _custom_settings["notify_min_score"] = body.notify_min_score
    if body.email_to is not None:
        settings.email_to = body.email_to
        _custom_settings["email_to"] = body.email_to
    _save_persisted_settings(_custom_settings)
    return _settings_response()


# --- AI Chat ---

class ChatMessage(BaseModel):
    role: str
    content: str


class ChatRequest(BaseModel):
    message: str
    history: list[ChatMessage] = []


class ConfigChanges(BaseModel):
    added_keywords: list[str] = []
    added_subreddits: list[str] = []
    added_platform_queries: list[dict[str, str]] = []
    scrape_triggered: bool = False
    summary: str = ""


class ChatResponse(BaseModel):
    answer: str
    leads: list[LeadOut]
    filters_used: dict[str, Any]
    intent: str
    total_found: int
    config_changes: ConfigChanges | None = None


class AnalyzeResponse(BaseModel):
    quality_assessment: str
    actual_skills_needed: list[str]
    estimated_budget: str | None
    red_flags: list[str]
    outreach_suggestion: str
    recommendation: str
    confidence: float
    summary: str


class SmartScoreResponse(BaseModel):
    llm_score: int
    reasoning: str
    clarity_score: int
    legitimacy_score: int
    budget_fairness: int
    demand_score: int


def _safe_int(val: Any) -> int | None:
    try:
        return int(val) if val is not None else None
    except (ValueError, TypeError):
        return None


def _safe_float(val: Any) -> float | None:
    try:
        return float(val) if val is not None else None
    except (ValueError, TypeError):
        return None


async def _apply_configure_intent(
    session: AsyncSession,
    user_message: str,
    parsed: dict[str, Any],
) -> ConfigChanges:
    """When the LLM detects a 'configure' intent, dynamically update keywords,
    subreddits, and platform queries, then kick off a fresh scrape."""
    persisted = _load_persisted_settings()
    current_keywords = persisted.get("keywords", [])

    sub_result = await session.execute(select(Subreddit))
    current_subreddits = [s.name for s in sub_result.scalars().all()]

    ps_result = await session.execute(select(PlatformSource))
    current_ps = [
        {"platform": p.platform, "query": p.query}
        for p in ps_result.scalars().all()
    ]

    config = await generate_scrape_config(
        user_message, current_keywords, current_subreddits, current_ps,
    )

    changes = ConfigChanges()

    new_keywords = config.get("add_keywords", [])
    if new_keywords:
        existing_lower = {k.lower() for k in current_keywords}
        actually_new = [k for k in new_keywords if k.lower() not in existing_lower]
        if actually_new:
            updated_kws = current_keywords + actually_new
            _custom_settings["keywords"] = updated_kws
            settings.default_keywords = updated_kws
            _save_persisted_settings(_custom_settings)
            changes.added_keywords = actually_new

    new_subs = config.get("add_subreddits", [])
    if new_subs:
        existing_subs_lower = {s.lower() for s in current_subreddits}
        for sub_name in new_subs:
            if sub_name.lower() not in existing_subs_lower:
                session.add(Subreddit(name=sub_name, enabled=True))
                changes.added_subreddits.append(sub_name)
        if changes.added_subreddits:
            await session.commit()

    for tq in config.get("add_twitter_queries", []):
        existing = await session.execute(
            select(PlatformSource).where(
                PlatformSource.platform == "twitter",
                PlatformSource.query == tq,
            )
        )
        if not existing.scalar_one_or_none():
            session.add(PlatformSource(platform="twitter", query=tq, enabled=True))
            changes.added_platform_queries.append({"platform": "twitter", "query": tq})

    for uq in config.get("add_upwork_queries", []):
        existing = await session.execute(
            select(PlatformSource).where(
                PlatformSource.platform == "upwork",
                PlatformSource.query == uq,
            )
        )
        if not existing.scalar_one_or_none():
            session.add(PlatformSource(platform="upwork", query=uq, enabled=True))
            changes.added_platform_queries.append({"platform": "upwork", "query": uq})

    if changes.added_platform_queries:
        await session.commit()

    has_changes = (
        changes.added_keywords
        or changes.added_subreddits
        or changes.added_platform_queries
    )
    if has_changes:
        changes.scrape_triggered = True
        task = asyncio.create_task(_run_scrape(async_session, trigger="ai_configure"))
        task.add_done_callback(lambda t: logger.error("Scrape task error: %s", t.exception()) if t.exception() else None)

    changes.summary = config.get("summary", "Configuration updated.")
    return changes


def _build_lead_query(filters: dict[str, Any]):
    """Build SELECT and COUNT queries from parsed LLM filters."""
    q = select(Lead).where(Lead.duplicate_of.is_(None))
    count_q = select(func.count(Lead.id)).where(Lead.duplicate_of.is_(None))

    if filters.get("subreddit"):
        sub_val = str(filters["subreddit"])
        q = q.where(Lead.subreddit == sub_val)
        count_q = count_q.where(Lead.subreddit == sub_val)
    if filters.get("post_type"):
        q = q.where(Lead.post_type == str(filters["post_type"]))
        count_q = count_q.where(Lead.post_type == str(filters["post_type"]))

    min_s = _safe_int(filters.get("min_score"))
    if min_s is not None:
        q = q.where(Lead.score >= min_s)
        count_q = count_q.where(Lead.score >= min_s)
    max_s = _safe_int(filters.get("max_score"))
    if max_s is not None:
        q = q.where(Lead.score <= max_s)
        count_q = count_q.where(Lead.score <= max_s)

    min_b = _safe_float(filters.get("min_budget"))
    if min_b is not None:
        q = q.where(Lead.budget_max >= min_b)
        count_q = count_q.where(Lead.budget_max >= min_b)
    max_b = _safe_float(filters.get("max_budget"))
    if max_b is not None:
        q = q.where(Lead.budget_min <= max_b)
        count_q = count_q.where(Lead.budget_min <= max_b)

    if filters.get("skill"):
        skill_pat = f'%"{str(filters["skill"]).lower()}"%'
        skill_flt = cast(func.lower(Lead.skills), String).like(skill_pat)
        q = q.where(skill_flt)
        count_q = count_q.where(skill_flt)
    if filters.get("search"):
        like = f"%{str(filters['search'])}%"
        q = q.where(Lead.title.ilike(like) | Lead.body.ilike(like))
        count_q = count_q.where(Lead.title.ilike(like) | Lead.body.ilike(like))
    if filters.get("status"):
        q = q.where(Lead.status == str(filters["status"]))
        count_q = count_q.where(Lead.status == str(filters["status"]))
    if filters.get("bookmarked") is not None and filters["bookmarked"] is not None:
        q = q.where(Lead.bookmarked == bool(filters["bookmarked"]))
        count_q = count_q.where(Lead.bookmarked == bool(filters["bookmarked"]))
    if filters.get("geo_region"):
        q = q.where(Lead.geo_region == str(filters["geo_region"]))
        count_q = count_q.where(Lead.geo_region == str(filters["geo_region"]))

    ALLOWED_SORT = {"score", "created_at", "budget_max", "scraped_at"}
    sort_col_name = filters.get("sort_by") or "score"
    if sort_col_name not in ALLOWED_SORT:
        sort_col_name = "score"
    sort_col = getattr(Lead, sort_col_name, Lead.score)
    sort_direction = filters.get("sort_dir") or "desc"
    if sort_direction == "asc":
        q = q.order_by(sort_col.asc())
    else:
        q = q.order_by(sort_col.desc())

    page_size = min(_safe_int(filters.get("page_size")) or 10, 25)
    q = q.limit(page_size)

    return q, count_q


@app.post("/api/chat", response_model=ChatResponse)
async def ai_chat(body: ChatRequest, session: AsyncSession = Depends(get_session)):
    if not _HAS_LLM or not settings.groq_api_key:
        raise HTTPException(503, "Groq API key not configured. Set RLE_GROQ_API_KEY.")

    parsed = await parse_user_query(body.message)
    intent = parsed.get("intent", "search")
    filters = parsed.get("filters", {})
    config_changes: ConfigChanges | None = None

    if intent == "configure":
        config_changes = await _apply_configure_intent(session, body.message, parsed)

        search_terms = []
        configure_block = parsed.get("configure", {})
        if configure_block:
            search_terms = configure_block.get("add_keywords", [])
        skills = parsed.get("skills_mentioned", [])
        if skills:
            search_terms.extend(skills)

        if search_terms:
            combined = " ".join(search_terms[:5])
            filters["search"] = combined

    q, count_q = _build_lead_query(filters)

    total_r = await session.execute(count_q)
    total_found = total_r.scalar() or 0

    result = await session.execute(q)
    leads = result.scalars().all()
    lead_dicts = []
    for lead in leads:
        d = {
            "id": lead.id,
            "title": lead.title,
            "body": lead.body[:500],
            "author": lead.author,
            "subreddit": lead.subreddit,
            "url": lead.url,
            "budget_min": lead.budget_min,
            "budget_max": lead.budget_max,
            "skills": lead.skills or [],
            "score": lead.score,
            "post_type": lead.post_type,
            "status": lead.status,
            "geo_region": lead.geo_region,
            "created_at": str(lead.created_at),
        }
        lead_dicts.append(d)

    extra_context = {"total_leads_in_db": total_found}
    if config_changes:
        extra_context["configuration_changes"] = {
            "keywords_added": config_changes.added_keywords,
            "subreddits_added": config_changes.added_subreddits,
            "platform_queries_added": config_changes.added_platform_queries,
            "scrape_triggered": config_changes.scrape_triggered,
        }

    answer = await synthesize_results(body.message, lead_dicts, extra_context)

    return ChatResponse(
        answer=answer,
        leads=[LeadOut.model_validate(l) for l in leads],
        filters_used=filters,
        intent=intent,
        total_found=total_found,
        config_changes=config_changes,
    )


@app.get("/api/leads/{lead_id}/analyze", response_model=AnalyzeResponse)
async def analyze_lead_endpoint(lead_id: int, session: AsyncSession = Depends(get_session)):
    if not _HAS_LLM or not settings.groq_api_key:
        raise HTTPException(503, "Groq API key not configured. Set RLE_GROQ_API_KEY.")

    result = await session.execute(select(Lead).where(Lead.id == lead_id))
    lead = result.scalar_one_or_none()
    if not lead:
        raise HTTPException(404, "Lead not found")

    lead_data = {
        "title": lead.title,
        "body": lead.body,
        "author": lead.author,
        "subreddit": lead.subreddit,
        "post_type": lead.post_type,
        "budget_min": lead.budget_min,
        "budget_max": lead.budget_max,
        "skills": lead.skills or [],
        "author_karma": lead.author_karma,
        "author_age_days": lead.author_age_days,
        "score": lead.score,
        "negative_flags": lead.negative_flags or [],
        "geo_region": lead.geo_region,
    }

    analysis = await llm_analyze_lead(lead_data)
    return AnalyzeResponse(**analysis)


@app.get("/api/leads/{lead_id}/smart-score", response_model=SmartScoreResponse)
async def smart_score_endpoint(lead_id: int, session: AsyncSession = Depends(get_session)):
    if not _HAS_LLM or not settings.groq_api_key:
        raise HTTPException(503, "Groq API key not configured. Set RLE_GROQ_API_KEY.")

    result = await session.execute(select(Lead).where(Lead.id == lead_id))
    lead = result.scalar_one_or_none()
    if not lead:
        raise HTTPException(404, "Lead not found")

    lead_data = {
        "title": lead.title,
        "body": lead.body,
        "budget_min": lead.budget_min,
        "budget_max": lead.budget_max,
        "skills": lead.skills or [],
        "author_karma": lead.author_karma,
        "author_age_days": lead.author_age_days,
        "score": lead.score,
    }

    scores = await generate_smart_score(lead_data)
    return SmartScoreResponse(**scores)


# --- Static file serving (Docker production mode) ---

try:
    from static_serve import mount_static
    mount_static(app)
except ImportError:
    pass
