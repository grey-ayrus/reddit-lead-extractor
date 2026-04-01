import sys
import os
import asyncio
from datetime import datetime, timezone

import pytest
import pytest_asyncio

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))

from sqlalchemy.ext.asyncio import create_async_engine, async_sessionmaker, AsyncSession
from httpx import AsyncClient, ASGITransport

from database import Base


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
async def client(db_session):
    import database
    import main as main_module

    original_session = database.async_session
    original_get_session = main_module.get_session

    test_engine = create_async_engine("sqlite+aiosqlite:///:memory:", echo=False)
    test_session_factory = async_sessionmaker(test_engine, class_=AsyncSession, expire_on_commit=False)

    async with test_engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)

    async def override_get_session():
        async with test_session_factory() as session:
            yield session

    main_module.app.dependency_overrides[database.get_session] = override_get_session
    database.async_session = test_session_factory

    transport = ASGITransport(app=main_module.app)
    async with AsyncClient(transport=transport, base_url="http://test") as c:
        yield c

    main_module.app.dependency_overrides.clear()
    database.async_session = original_session

    async with test_engine.begin() as conn:
        await conn.run_sync(Base.metadata.drop_all)
    await test_engine.dispose()


@pytest_asyncio.fixture
async def seeded_db(client):
    from models import Lead

    test_engine = create_async_engine("sqlite+aiosqlite:///:memory:", echo=False)
    test_sf = async_sessionmaker(test_engine, class_=AsyncSession, expire_on_commit=False)

    import database
    engine = database.async_session.kw.get("bind", None)

    async with database.async_session() as session:
        for i in range(5):
            lead = Lead(
                title=f"Test Lead {i} - Python Developer Needed",
                body=f"We need a python developer for project {i}. Budget ${'500' if i % 2 == 0 else '1000'}.",
                author=f"user{i}",
                subreddit="freelance" if i < 3 else "forhire",
                url=f"https://reddit.com/r/test/{i}",
                reddit_id=f"test_{i}_{datetime.now(timezone.utc).timestamp()}",
                score=20 + i * 15,
                post_type="hiring" if i < 3 else "for_hire",
                source_platform="reddit",
                status="new",
                skills=["python", "react"] if i % 2 == 0 else ["javascript"],
                negative_flags=[],
                created_at=datetime.now(timezone.utc),
            )
            session.add(lead)
        await session.commit()

    yield
