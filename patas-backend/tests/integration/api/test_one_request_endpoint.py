"""GET /applications/{id}: one request seen from the caller's side, for the page of
that request (US-43 replaces the page's search through both lists). Ana owns Rex,
Bruno asked for it, Carla is someone else."""

from uuid import UUID

import httpx
from adoption_endpoint import ANA, BRUNO, CARLA, S, _bearer, _request, _save, _seed_rex
from sqlalchemy.ext.asyncio import AsyncEngine
from token_issuer import TokenIssuer


async def _get(
    client: httpx.AsyncClient, issuer: TokenIssuer, who: dict[str, str], path: str
) -> httpx.Response:
    return await client.get(path, headers=_bearer(issuer.token(**who)))


async def _accepted_request(engine: AsyncEngine) -> UUID:
    rex = await _seed_rex(engine, "reserve")
    request = _request(rex, BRUNO, S.ACCEPTED)
    await _save(engine, request)
    return request.id


async def test_the_owner_sees_it_as_in_the_received_list(
    client: httpx.AsyncClient, issuer: TokenIssuer, engine: AsyncEngine
) -> None:
    request = await _accepted_request(engine)

    one = await _get(client, issuer, ANA, f"/applications/{request}")
    listed = await _get(client, issuer, ANA, "/me/received-applications")

    assert one.status_code == 200, one.text
    assert one.json()["role"] == "owner"
    # The same row the list gives, compatibility notes included.
    assert one.json()["request"] == listed.json()[0]


async def test_the_applicant_sees_it_as_in_the_sent_list(
    client: httpx.AsyncClient, issuer: TokenIssuer, engine: AsyncEngine
) -> None:
    request = await _accepted_request(engine)

    one = await _get(client, issuer, BRUNO, f"/applications/{request}")
    listed = await _get(client, issuer, BRUNO, "/me/applications")

    assert one.status_code == 200, one.text
    assert one.json()["role"] == "applicant"
    assert one.json()["request"] == listed.json()[0]


async def test_someone_else_and_an_unknown_id_both_get_404(
    client: httpx.AsyncClient, issuer: TokenIssuer, engine: AsyncEngine
) -> None:
    request = await _accepted_request(engine)

    others = await _get(client, issuer, CARLA, f"/applications/{request}")
    unknown = await _get(client, issuer, ANA, f"/applications/{UUID(int=1)}")

    assert others.status_code == 404
    assert unknown.status_code == 404


async def test_it_needs_a_session(client: httpx.AsyncClient) -> None:
    response = await client.get(f"/applications/{UUID(int=1)}")

    assert response.status_code == 401
