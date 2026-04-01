from __future__ import annotations

import asyncio
import logging
from datetime import datetime, timezone

from config import settings

logger = logging.getLogger(__name__)

_scheduler_task: asyncio.Task | None = None
_scheduler_running = False


async def _scheduler_loop(run_scrape_fn, session_factory):
    global _scheduler_running
    _scheduler_running = True
    logger.info("Scheduler started: scraping every %d minutes", settings.scrape_interval_minutes)

    try:
        logger.info("Running initial scheduled scrape at %s", datetime.now(timezone.utc).isoformat())
        await run_scrape_fn(session_factory, trigger="scheduled")
    except Exception as e:
        logger.error("Initial scheduled scrape failed: %s", e)

    while _scheduler_running and settings.scrape_enabled:
        await asyncio.sleep(settings.scrape_interval_minutes * 60)
        if not _scheduler_running or not settings.scrape_enabled:
            break

        logger.info("Scheduled scrape triggered at %s", datetime.now(timezone.utc).isoformat())
        try:
            await run_scrape_fn(session_factory, trigger="scheduled")
        except Exception as e:
            logger.error("Scheduled scrape failed: %s", e)

    _scheduler_running = False
    logger.info("Scheduler stopped")


def start_scheduler(run_scrape_fn, session_factory):
    global _scheduler_task
    if _scheduler_task and not _scheduler_task.done():
        return False
    _scheduler_task = asyncio.create_task(_scheduler_loop(run_scrape_fn, session_factory))
    return True


def stop_scheduler():
    global _scheduler_running
    _scheduler_running = False
    return True


def is_scheduler_running() -> bool:
    return _scheduler_running and _scheduler_task is not None and not _scheduler_task.done()
