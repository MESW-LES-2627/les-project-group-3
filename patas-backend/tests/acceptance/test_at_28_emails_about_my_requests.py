"""AT-28: emails arrive when a request changes (US-33).

Every test goes through the endpoints to the real database; the mail server is
replaced by a sender that remembers what it was asked to send. Ana owns Rex, Bruno
asks for him. Whoever acts is never emailed about their own action.
"""

from uuid import UUID

import httpx
from adoption_endpoint import ANA, BRUNO, _bearer, _seed_rex
from sqlalchemy.ext.asyncio import AsyncEngine
from token_issuer import TokenIssuer

from patas_backend.services.email import EmailMessage, InMemoryEmailSender

HOUSE = {
    "housing": "house_with_yard",
    "activity": "high",
    "time_away": "half_day",
    "experience": "experienced",
    "has_children": True,
    "has_dogs": True,
    "has_cats": False,
}


def _emails(sender: InMemoryEmailSender, who: dict[str, str]) -> list[EmailMessage]:
    return list(sender.sent_to(who["email"]))


async def _bruno_requests_rex(
    client: httpx.AsyncClient, issuer: TokenIssuer, engine: AsyncEngine
) -> UUID:
    rex = await _seed_rex(engine)
    bruno = _bearer(issuer.token(**BRUNO))
    profile = await client.put("/me/matchmaker-profile", json=HOUSE, headers=bruno)
    assert profile.status_code == 200
    sent = await client.post(
        f"/animals/{rex.id}/applications",
        json={"note": "I have a garden."},
        headers=bruno,
    )
    assert sent.status_code == 201, sent.text
    return UUID(sent.json()["id"])


async def _act(
    client: httpx.AsyncClient,
    issuer: TokenIssuer,
    who: dict[str, str],
    application_id: UUID,
    action: str,
) -> None:
    response = await client.post(
        f"/applications/{application_id}/{action}",
        headers=_bearer(issuer.token(**who)),
    )
    assert response.status_code == 200, response.text


async def _say(
    client: httpx.AsyncClient,
    issuer: TokenIssuer,
    who: dict[str, str],
    application_id: UUID,
    body: str,
) -> None:
    sent = await client.post(
        f"/applications/{application_id}/messages",
        json={"body": body},
        headers=_bearer(issuer.token(**who)),
    )
    assert sent.status_code == 201, sent.text


async def _open_message_notification(
    client: httpx.AsyncClient, issuer: TokenIssuer, who: dict[str, str]
) -> None:
    headers = _bearer(issuer.token(**who))
    inbox = await client.get("/me/notifications", headers=headers)
    assert inbox.status_code == 200, inbox.text
    (unread,) = [
        n
        for n in inbox.json()["notifications"]
        if n["kind"] == "message_posted" and n["read_at"] is None
    ]
    opened = await client.post(
        f"/me/notifications/{unread['id']}/read", headers=headers
    )
    assert opened.status_code == 200, opened.text


async def test_at_28_ana_gets_an_email_when_bruno_asks_for_rex(
    client: httpx.AsyncClient,
    issuer: TokenIssuer,
    engine: AsyncEngine,
    email_sender: InMemoryEmailSender,
) -> None:
    # Given Bruno sends a request for Rex
    await _bruno_requests_rex(client, issuer, engine)

    # Then Ana receives an email saying she has a new request
    (email,) = _emails(email_sender, ANA)
    assert email.subject == "New adoption request for Rex"
    assert "Bruno wants to adopt Rex." in email.text
    assert "/requests?view=received" in email.text
    # And Bruno is not emailed about his own request
    assert _emails(email_sender, BRUNO) == []


async def test_at_28_bruno_gets_an_email_when_ana_accepts_or_declines(
    client: httpx.AsyncClient,
    issuer: TokenIssuer,
    engine: AsyncEngine,
    email_sender: InMemoryEmailSender,
) -> None:
    request = await _bruno_requests_rex(client, issuer, engine)

    # When Ana accepts it, then Bruno receives an email with the new status
    await _act(client, issuer, ANA, request, "accept")
    (accepted,) = _emails(email_sender, BRUNO)
    assert accepted.subject == "Ana accepted your request for Rex"
    assert f"/requests/{request}" in accepted.text

    # When Ana then declines it, then Bruno receives that too
    await _act(client, issuer, ANA, request, "decline")
    assert [e.subject for e in _emails(email_sender, BRUNO)] == [
        "Ana accepted your request for Rex",
        "Your request for Rex was declined",
    ]
    # And Ana only got the email about the request
    assert len(_emails(email_sender, ANA)) == 1


async def test_at_28_messages_send_one_email_until_ana_opens_it(
    client: httpx.AsyncClient,
    issuer: TokenIssuer,
    engine: AsyncEngine,
    email_sender: InMemoryEmailSender,
) -> None:
    request = await _bruno_requests_rex(client, issuer, engine)
    await _act(client, issuer, ANA, request, "accept")

    # When Bruno sends Ana two messages before she opens anything
    await _say(client, issuer, BRUNO, request, "Can I visit on Saturday?")
    await _say(client, issuer, BRUNO, request, "Or Sunday?")

    # Then Ana receives one email about them
    def about_messages() -> list[EmailMessage]:
        return [
            e
            for e in _emails(email_sender, ANA)
            if e.subject == "New message about Rex"
        ]

    (first,) = about_messages()
    assert "Bruno sent you a message about Rex." in first.text

    # When she opens it and Bruno writes again
    await _open_message_notification(client, issuer, ANA)
    await _say(client, issuer, BRUNO, request, "Saturday then.")

    # Then she receives a new email
    assert len(about_messages()) == 2
    # And Bruno is never emailed about his own messages
    assert [e.subject for e in _emails(email_sender, BRUNO)] == [
        "Ana accepted your request for Rex"
    ]


async def test_at_28_no_email_includes_the_other_persons_contact_details(
    client: httpx.AsyncClient,
    issuer: TokenIssuer,
    engine: AsyncEngine,
    email_sender: InMemoryEmailSender,
) -> None:
    request = await _bruno_requests_rex(client, issuer, engine)
    await _act(client, issuer, ANA, request, "accept")
    await _say(client, issuer, BRUNO, request, "My number is 912 345 678.")
    await _say(client, issuer, ANA, request, "Call me at 913 000 000.")

    assert len(email_sender.sent) == 4
    for email in email_sender.sent:
        assert email.html is not None
        for body in (email.subject, email.text, email.html):
            # No address, of either side
            assert "@" not in body
            # Nor what was written in the conversation
            assert "912 345 678" not in body
            assert "913 000 000" not in body
