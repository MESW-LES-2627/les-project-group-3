import httpx
import pytest
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker
from token_issuer import TokenIssuer

from patas_backend.services.users import UserNotFound, UserService

Factory = async_sessionmaker[AsyncSession]


def _bearer(token: str) -> dict[str, str]:
    return {"Authorization": f"Bearer {token}"}


async def test_granted_user_is_admin_through_the_api(
    client: httpx.AsyncClient, issuer: TokenIssuer, session_factory: Factory
) -> None:
    # The first request creates the user, as signing in to the app does.
    await client.get("/me", headers=_bearer(issuer.token()))

    # Email case does not matter, like the unique index on lower(email).
    await UserService(session_factory).grant_platform_admin("ANA@example.com")

    response = await client.get("/me", headers=_bearer(issuer.token()))
    assert response.json()["is_platform_admin"] is True


async def test_granting_twice_keeps_the_user_admin(
    client: httpx.AsyncClient, issuer: TokenIssuer, session_factory: Factory
) -> None:
    await client.get("/me", headers=_bearer(issuer.token()))
    service = UserService(session_factory)

    await service.grant_platform_admin("ana@example.com")
    user = await service.grant_platform_admin("ana@example.com")

    assert user.is_platform_admin is True


async def test_profile_change_keeps_admin_rights(
    client: httpx.AsyncClient, issuer: TokenIssuer, session_factory: Factory
) -> None:
    await client.get("/me", headers=_bearer(issuer.token()))
    await UserService(session_factory).grant_platform_admin("ana@example.com")

    response = await client.patch(
        "/me", headers=_bearer(issuer.token()), json={"name": "Ana Admin"}
    )

    assert response.json()["is_platform_admin"] is True


async def test_unknown_email_is_refused(session_factory: Factory) -> None:
    with pytest.raises(UserNotFound):
        await UserService(session_factory).grant_platform_admin("nobody@example.com")


async def test_revoked_user_is_no_longer_admin_through_the_api(
    client: httpx.AsyncClient, issuer: TokenIssuer, session_factory: Factory
) -> None:
    await client.get("/me", headers=_bearer(issuer.token()))
    service = UserService(session_factory)
    await service.grant_platform_admin("ana@example.com")

    await service.revoke_platform_admin("ANA@example.com")

    response = await client.get("/me", headers=_bearer(issuer.token()))
    assert response.json()["is_platform_admin"] is False


async def test_revoking_an_unknown_email_is_refused(session_factory: Factory) -> None:
    with pytest.raises(UserNotFound):
        await UserService(session_factory).revoke_platform_admin("nobody@example.com")
