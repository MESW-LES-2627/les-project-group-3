from typing import Annotated
from uuid import UUID

import httpx
from fastapi import Depends, FastAPI

from patas_backend.auth.dependencies import get_current_user, require_platform_admin
from patas_backend.models.user import User


def _app() -> FastAPI:
    app = FastAPI()

    @app.get("/admin")
    async def admin_area(
        user: Annotated[User, Depends(require_platform_admin)],
    ) -> dict[str, bool]:
        return {"is_platform_admin": user.is_platform_admin}

    return app


def _user(*, is_platform_admin: bool) -> User:
    return User(
        id=UUID("5c6d7e8f-9a0b-4c1d-8e2f-3a4b5c6d7e8f"),
        name="Ana",
        email="ana@example.com",
        username="ana",
        is_platform_admin=is_platform_admin,
    )


async def _get_admin(app: FastAPI) -> httpx.Response:
    async with httpx.AsyncClient(
        transport=httpx.ASGITransport(app=app), base_url="http://testserver"
    ) as client:
        return await client.get("/admin")


async def test_platform_admin_route_preserves_unauthenticated_401() -> None:
    response = await _get_admin(_app())

    assert response.status_code == 401
    assert response.headers["www-authenticate"] == "Bearer"


async def test_platform_admin_route_rejects_non_admin() -> None:
    app = _app()
    app.dependency_overrides[get_current_user] = lambda: _user(
        is_platform_admin=False
    )

    response = await _get_admin(app)

    assert response.status_code == 403


async def test_platform_admin_route_allows_admin() -> None:
    app = _app()
    app.dependency_overrides[get_current_user] = lambda: _user(
        is_platform_admin=True
    )

    response = await _get_admin(app)

    assert response.status_code == 200
    assert response.json() == {"is_platform_admin": True}
