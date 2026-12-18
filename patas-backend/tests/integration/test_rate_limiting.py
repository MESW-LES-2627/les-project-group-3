from datetime import UTC, datetime
from uuid import UUID, uuid4

import httpx
import pytest

from patas_backend.auth.api import get_user_service
from patas_backend.auth.dependencies import get_current_user
from patas_backend.config import Settings
from patas_backend.main import create_app
from patas_backend.models.report import Report, ReportStatus
from patas_backend.models.user import User
from patas_backend.routers.matchmaker_swipes import get_matchmaker_swipe_service
from patas_backend.routers.reports import get_report_service


class FakeClock:
    def __init__(self, now: float = 1000.0) -> None:
        self.now = now

    def __call__(self) -> float:
        return self.now

    def advance(self, seconds: float) -> None:
        self.now += seconds


class _StubUserService:
    async def is_username_available(self, username: str) -> bool:
        return True


class _StubSwipeService:
    async def list_feed(self, user: User) -> list[object]:
        return []


class _StubReportService:
    async def submit(self, report: Report) -> Report:
        return Report(
            id=report.id,
            reporter_id=report.reporter_id,
            reason=report.reason,
            reported_animal_id=report.reported_animal_id,
            reported_request_id=report.reported_request_id,
            reported_conversation_id=report.reported_conversation_id,
            status=ReportStatus.PENDING,
            created_at=datetime.now(UTC),
        )


def _fake_user(user_id: UUID | None = None) -> User:
    uid = user_id or uuid4()
    return User(
        id=uid,
        name="Ana",
        email="ana@example.com",
        username="ana",
    )


@pytest.mark.asyncio
async def test_username_check_rate_limit_refuses_and_recovers() -> None:
    clock = FakeClock()
    settings = Settings(
        rate_limit_username_max=2,
        rate_limit_username_window_seconds=60,
    )
    app = create_app(settings=settings, clock=clock)
    app.dependency_overrides[get_user_service] = lambda: _StubUserService()

    transport = httpx.ASGITransport(app=app)
    async with httpx.AsyncClient(transport=transport, base_url="http://test") as client:
        headers_a = {"X-Forwarded-For": "203.0.113.1"}
        headers_b = {"X-Forwarded-For": "203.0.113.2"}

        assert (
            await client.get("/usernames/ana", headers=headers_a)
        ).status_code == 200
        assert (
            await client.get("/usernames/ana", headers=headers_a)
        ).status_code == 200

        blocked = await client.get("/usernames/ana", headers=headers_a)
        assert blocked.status_code == 429
        assert blocked.json()["detail"]["code"] == "rate_limited"
        assert int(blocked.headers["retry-after"]) == 60

        # Different IP is not affected.
        assert (
            await client.get("/usernames/ana", headers=headers_b)
        ).status_code == 200

        # Same IP recovers after the window elapses.
        clock.advance(60.0)
        assert (
            await client.get("/usernames/ana", headers=headers_a)
        ).status_code == 200


@pytest.mark.asyncio
async def test_matchmaker_feed_rate_limit_refuses_and_recovers() -> None:
    clock = FakeClock()
    settings = Settings(
        rate_limit_matchmaker_feed_max=2,
        rate_limit_matchmaker_feed_window_seconds=30,
    )
    app = create_app(settings=settings, clock=clock)
    current = {"user": _fake_user()}
    app.dependency_overrides[get_current_user] = lambda: current["user"]
    app.dependency_overrides[get_matchmaker_swipe_service] = lambda: _StubSwipeService()

    transport = httpx.ASGITransport(app=app)
    async with httpx.AsyncClient(transport=transport, base_url="http://test") as client:
        assert (await client.get("/me/matchmaker/swipes/feed")).status_code == 200
        assert (await client.get("/me/matchmaker/swipes/feed")).status_code == 200

        blocked = await client.get("/me/matchmaker/swipes/feed")
        assert blocked.status_code == 429
        assert int(blocked.headers["retry-after"]) == 30

        # Another authenticated user has an independent bucket.
        first_user = current["user"]
        current["user"] = _fake_user()
        assert (await client.get("/me/matchmaker/swipes/feed")).status_code == 200

        # Original user recovers after window expires.
        current["user"] = first_user
        clock.advance(30.0)
        assert (await client.get("/me/matchmaker/swipes/feed")).status_code == 200


@pytest.mark.asyncio
async def test_reporting_rate_limit_refuses_and_recovers() -> None:
    clock = FakeClock()
    settings = Settings(
        rate_limit_reports_max=2,
        rate_limit_reports_window_seconds=300,
    )
    app = create_app(settings=settings, clock=clock)
    user = _fake_user()
    app.dependency_overrides[get_current_user] = lambda: user
    app.dependency_overrides[get_report_service] = lambda: _StubReportService()

    payload = {"reason": "Spam listing", "reported_animal_id": str(uuid4())}
    transport = httpx.ASGITransport(app=app)
    async with httpx.AsyncClient(transport=transport, base_url="http://test") as client:
        assert (await client.post("/reports", json=payload)).status_code == 201
        assert (await client.post("/reports", json=payload)).status_code == 201

        blocked = await client.post("/reports", json=payload)
        assert blocked.status_code == 429
        assert int(blocked.headers["retry-after"]) == 300

        clock.advance(300.0)
        assert (await client.post("/reports", json=payload)).status_code == 201
