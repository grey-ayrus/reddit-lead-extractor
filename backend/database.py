import logging

from sqlalchemy import text
from sqlalchemy.ext.asyncio import create_async_engine, async_sessionmaker, AsyncSession
from sqlalchemy.orm import DeclarativeBase

from config import settings

logger = logging.getLogger(__name__)

engine = create_async_engine(
    settings.database_url,
    echo=False,
    connect_args={"timeout": 30},
)
async_session = async_sessionmaker(engine, class_=AsyncSession, expire_on_commit=False)


class Base(DeclarativeBase):
    pass


async def _migrate_columns(conn):
    """Add columns that exist in the model but are missing from the DB."""
    migrations = [
        ("leads", "num_comments", "INTEGER DEFAULT 0"),
    ]
    for table, col, col_type in migrations:
        try:
            existing = await conn.execute(text(f"PRAGMA table_info({table})"))
            cols = [r[1] for r in existing]
            if col not in cols:
                await conn.execute(text(f"ALTER TABLE {table} ADD COLUMN {col} {col_type}"))
                logger.info("Migrated: added %s.%s", table, col)
        except Exception as e:
            logger.warning("Migration skipped for %s.%s: %s", table, col, e)


async def init_db():
    async with engine.begin() as conn:
        from models import Lead, Subreddit, ScrapeRun, PlatformSource, SavedFilter  # noqa: F401
        await conn.run_sync(Base.metadata.create_all)
        await _migrate_columns(conn)

    async with async_session() as session:
        from sqlalchemy import select
        from models import Subreddit as Sub, PlatformSource as PS

        result = await session.execute(select(Sub))
        if not result.scalars().first():
            for name in settings.default_subreddits:
                session.add(Sub(name=name, enabled=True))
            await session.commit()

        ps_result = await session.execute(select(PS))
        if not ps_result.scalars().first():
            session.add(PS(platform="hackernews", query="who-is-hiring", enabled=True))
            for q in settings.twitter_default_queries:
                session.add(PS(platform="twitter", query=q, enabled=True))
            for q in settings.upwork_default_queries:
                session.add(PS(platform="upwork", query=q, enabled=True))
            await session.commit()


async def get_session() -> AsyncSession:
    async with async_session() as session:
        yield session
