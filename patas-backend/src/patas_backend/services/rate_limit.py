import math
import time
from collections import deque
from collections.abc import Callable
from dataclasses import dataclass
from typing import Annotated

from fastapi import Depends, HTTPException, Request, status

from patas_backend.auth.dependencies import get_current_user
from patas_backend.config import Settings
from patas_backend.models.user import User


@dataclass(frozen=True, slots=True)
class RateLimitDecision:
    allowed: bool
    retry_after: int


class RateLimiter:
    """In-memory sliding-window rate limiter with an injectable clock (ADR 0050)."""

    def __init__(self, clock: Callable[[], float] = time.monotonic) -> None:
        self._clock = clock
        self._events: dict[tuple[str, str], deque[float]] = {}

    def check(
        self, scope: str, key: str, limit: int, window_seconds: int
    ) -> RateLimitDecision:
        now = self._clock()
        cutoff = now - window_seconds
        bucket_key = (scope, key)
        bucket = self._events.get(bucket_key)
        if bucket is None:
            bucket = deque()
            self._events[bucket_key] = bucket

        while bucket and bucket[0] <= cutoff:
            bucket.popleft()

        if len(bucket) >= limit:
            retry_after = max(1, math.ceil(bucket[0] + window_seconds - now))
            return RateLimitDecision(allowed=False, retry_after=retry_after)

        bucket.append(now)
        return RateLimitDecision(allowed=True, retry_after=0)


def client_ip(request: Request) -> str:
    """Resolve the caller IP, honouring proxy headers forwarded by Next.js / Render."""
    forwarded_for = request.headers.get("x-forwarded-for")
    if forwarded_for:
        first = forwarded_for.split(",", 1)[0].strip()
        if first:
            return first
    real_ip = request.headers.get("x-real-ip")
    if real_ip and real_ip.strip():
        return real_ip.strip()
    if request.client is not None:
        return request.client.host
    return "unknown"


def _enforce(
    request: Request,
    *,
    scope: str,
    key: str,
    limit: int,
    window_seconds: int,
) -> None:
    limiter: RateLimiter = request.app.state.rate_limiter
    decision = limiter.check(scope, key, limit, window_seconds)
    if not decision.allowed:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail={
                "code": "rate_limited",
                "message": "Too many requests. Please try again later.",
            },
            headers={"Retry-After": str(decision.retry_after)},
        )


def limit_username_check(request: Request) -> None:
    settings: Settings = request.app.state.settings
    _enforce(
        request,
        scope="username_check",
        key=client_ip(request),
        limit=settings.rate_limit_username_max,
        window_seconds=settings.rate_limit_username_window_seconds,
    )


def limit_matchmaker_feed(
    request: Request,
    user: Annotated[User, Depends(get_current_user)],
) -> None:
    settings: Settings = request.app.state.settings
    _enforce(
        request,
        scope="matchmaker_feed",
        key=str(user.id),
        limit=settings.rate_limit_matchmaker_feed_max,
        window_seconds=settings.rate_limit_matchmaker_feed_window_seconds,
    )


def limit_reports(
    request: Request,
    user: Annotated[User, Depends(get_current_user)],
) -> None:
    settings: Settings = request.app.state.settings
    _enforce(
        request,
        scope="reports",
        key=str(user.id),
        limit=settings.rate_limit_reports_max,
        window_seconds=settings.rate_limit_reports_window_seconds,
    )
