from starlette.requests import Request

from patas_backend.services.rate_limit import RateLimiter, client_ip


class FakeClock:
    def __init__(self, now: float = 1000.0) -> None:
        self.now = now

    def __call__(self) -> float:
        return self.now

    def advance(self, seconds: float) -> None:
        self.now += seconds


def test_rate_limiter_refuses_over_limit_and_recovers_after_window() -> None:
    clock = FakeClock(100.0)
    limiter = RateLimiter(clock=clock)

    assert limiter.check("username", "1.2.3.4", limit=2, window_seconds=60).allowed
    clock.advance(10.0)
    assert limiter.check("username", "1.2.3.4", limit=2, window_seconds=60).allowed

    denied = limiter.check("username", "1.2.3.4", limit=2, window_seconds=60)
    assert not denied.allowed
    assert denied.retry_after == 50

    # Other clients and scopes stay isolated.
    assert limiter.check("username", "5.6.7.8", limit=2, window_seconds=60).allowed
    assert limiter.check("reports", "1.2.3.4", limit=2, window_seconds=60).allowed

    # Once the oldest request falls outside the window, the client is allowed again.
    clock.advance(50.0)
    assert limiter.check("username", "1.2.3.4", limit=2, window_seconds=60).allowed


def _make_request(
    headers: list[tuple[bytes, bytes]] | None = None,
    client: tuple[str, int] | None = ("127.0.0.1", 5000),
) -> Request:
    scope = {
        "type": "http",
        "method": "GET",
        "path": "/usernames/ana",
        "headers": headers or [],
        "client": client,
    }
    return Request(scope)


def test_client_ip_prefers_proxy_headers_and_falls_back_cleanly() -> None:
    req_xff = _make_request(headers=[(b"x-forwarded-for", b"203.0.113.10, 10.0.0.1")])
    assert client_ip(req_xff) == "203.0.113.10"

    req_blank_xff = _make_request(
        headers=[(b"x-forwarded-for", b" , 10.0.0.1"), (b"x-real-ip", b"198.51.100.7")]
    )
    assert client_ip(req_blank_xff) == "198.51.100.7"

    req_client = _make_request(client=("192.0.2.5", 4321))
    assert client_ip(req_client) == "192.0.2.5"

    req_unknown = _make_request(client=None)
    assert client_ip(req_unknown) == "unknown"
