"""A mail server that fails never fails the request that caused the email (US-33)."""

import httpx
import pytest
from adoption_endpoint import BRUNO, _bearer, _seed_rex
from sqlalchemy.ext.asyncio import AsyncEngine
from token_issuer import TokenIssuer

from patas_backend.services.email import EmailMessage, InMemoryEmailSender


class UnreachableMailServer(InMemoryEmailSender):
    async def send(self, message: EmailMessage) -> None:
        raise ConnectionError("mail server unreachable")


@pytest.fixture
def email_sender() -> InMemoryEmailSender:
    return UnreachableMailServer()


async def test_a_request_is_sent_even_when_its_email_cannot_be(
    client: httpx.AsyncClient, issuer: TokenIssuer, engine: AsyncEngine
) -> None:
    rex = await _seed_rex(engine)
    bruno = _bearer(issuer.token(**BRUNO))
    profile = await client.put(
        "/me/matchmaker-profile",
        json={
            "housing": "house_with_yard",
            "activity": "high",
            "time_away": "half_day",
            "experience": "experienced",
            "has_children": True,
            "has_dogs": True,
            "has_cats": False,
        },
        headers=bruno,
    )
    assert profile.status_code == 200

    sent = await client.post(
        f"/animals/{rex.id}/applications",
        json={"note": "I have a garden."},
        headers=bruno,
    )

    assert sent.status_code == 201, sent.text
    mine = await client.get("/me/applications", headers=bruno)
    assert mine.status_code == 200
    assert [a["id"] for a in mine.json()] == [sent.json()["id"]]
