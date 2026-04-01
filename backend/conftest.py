import asyncio
import pytest
import pytest_asyncio
from httpx import AsyncClient, ASGITransport
from sqlalchemy.ext.asyncio import create_async_engine, async_sessionmaker, AsyncSession

from database import Base, get_session
from models import Lead, Subreddit, ScrapeRun  # noqa: F401
from main import app


@pytest.fixture(scope="session")
def event_loop():
    loop = asyncio.new_event_loop()
    yield loop
    loop.close()


@pytest_asyncio.fixture
async def db_session():
    engine = create_async_engine("sqlite+aiosqlite:///:memory:", echo=False)
    session_factory = async_sessionmaker(engine, class_=AsyncSession, expire_on_commit=False)

    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)

    async with session_factory() as session:
        yield session

    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.drop_all)
    await engine.dispose()


@pytest_asyncio.fixture
async def client(db_session: AsyncSession):
    async def _override_session():
        yield db_session

    app.dependency_overrides[get_session] = _override_session

    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as ac:
        yield ac

    app.dependency_overrides.clear()


@pytest_asyncio.fixture
async def seeded_db(db_session: AsyncSession):
    """Seed the test DB with sample subreddits and leads."""
    for name in ["forhire", "freelance", "remotejobs"]:
        db_session.add(Subreddit(name=name, enabled=True))
    await db_session.commit()

    from datetime import datetime, timezone
    now = datetime.now(timezone.utc)
    leads = [
        Lead(
            title=f"Test Lead {i}",
            body=f"Looking for a {'python' if i % 2 == 0 else 'react'} developer",
            author=f"user{i}",
            subreddit="forhire" if i % 3 != 0 else "freelance",
            url=f"https://reddit.com/r/forhire/test{i}",
            reddit_id=f"test{i}",
            budget_min=50.0 * i if i % 2 == 0 else None,
            budget_max=100.0 * i if i % 2 == 0 else None,
            contact_email=f"user{i}@test.com" if i % 3 == 0 else None,
            skills=["python", "django"] if i % 2 == 0 else ["react", "typescript"],
            score=20 * i,
            post_type="hiring" if i <= 3 else "for_hire",
            author_karma=100 * i,
            author_age_days=30 * i,
            created_at=now,
        )
        for i in range(1, 6)
    ]
    db_session.add_all(leads)
    await db_session.commit()
    return db_session
