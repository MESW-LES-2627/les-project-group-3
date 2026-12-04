"""AT-25 (#131): photos and PDFs in the conversation stay private.

Every test goes through the endpoints to the real database. R2 is stood in for by
the in-memory store (`files`) and Ably by the recording publisher (`live`). Ana owns
Rex, Bruno's request is the one Ana accepts, and Carla is someone else.
"""

import io
from urllib.parse import quote
from uuid import UUID

import httpx
import pytest
from adoption_endpoint import ANA, BRUNO, CARLA, _bearer, _request, _save, _seed_rex
from file_store import MemoryFileStore
from live import RecordingPublisher
from PIL import Image
from sqlalchemy.ext.asyncio import AsyncEngine
from token_issuer import TokenIssuer

GPS_IFD = 0x8825
PDF = b"%PDF-1.7\n1 0 obj << /Type /Catalog >> endobj\n%%EOF\n"


def _garden_photo_taken_at_home() -> bytes:
    exif = Image.Exif()
    gps = exif.get_ifd(GPS_IFD)
    gps[1] = "N"
    gps[2] = (41.0, 9.0, 0.0)
    gps[3] = "W"
    gps[4] = (8.0, 37.0, 0.0)
    out = io.BytesIO()
    Image.new("RGB", (40, 30), "green").save(out, "JPEG", exif=exif.tobytes())
    return out.getvalue()


async def _act(
    client: httpx.AsyncClient,
    issuer: TokenIssuer,
    who: dict[str, str],
    request: UUID,
    action: str,
) -> None:
    response = await client.post(
        f"/applications/{request}/{action}", headers=_bearer(issuer.token(**who))
    )
    assert response.status_code == 200, response.text


async def _ana_accepts_bruno(
    client: httpx.AsyncClient, issuer: TokenIssuer, engine: AsyncEngine
) -> UUID:
    rex = await _seed_rex(engine)
    request = _request(rex, BRUNO)
    await _save(engine, request)
    await _act(client, issuer, ANA, request.id, "accept")
    return request.id


async def _send(
    client: httpx.AsyncClient,
    issuer: TokenIssuer,
    who: dict[str, str],
    request: UUID,
    data: bytes,
    name: str,
) -> httpx.Response:
    return await client.post(
        f"/applications/{request}/files",
        content=data,
        headers={
            **_bearer(issuer.token(**who)),
            "Content-Type": "application/octet-stream",
            "X-File-Name": quote(name),
        },
    )


async def _open(
    client: httpx.AsyncClient,
    issuer: TokenIssuer,
    who: dict[str, str],
    request: UUID,
    message_id: str,
) -> httpx.Response:
    return await client.get(
        f"/applications/{request}/files/{message_id}",
        headers=_bearer(issuer.token(**who)),
    )


async def _conversation(
    client: httpx.AsyncClient,
    issuer: TokenIssuer,
    who: dict[str, str],
    request: UUID,
) -> httpx.Response:
    return await client.get(
        f"/applications/{request}/messages", headers=_bearer(issuer.token(**who))
    )


async def test_at_25_bruno_sends_a_photo_of_his_garden_and_ana_sees_it(
    client: httpx.AsyncClient,
    issuer: TokenIssuer,
    engine: AsyncEngine,
    live: RecordingPublisher,
) -> None:
    # Given Ana and Bruno's conversation
    request = await _ana_accepts_bruno(client, issuer, engine)
    live.sent.clear()

    # When Bruno sends a photo of his garden
    sent = await _send(
        client, issuer, BRUNO, request, _garden_photo_taken_at_home(), "garden.jpg"
    )

    # Then Ana is told at once, sees it in the conversation, and can open it
    assert sent.status_code == 201
    message = sent.json()
    ((name, notice),) = live.for_user(ANA["sub"])
    assert name == "message.posted"
    assert notice["kind"] == "photo"
    (shown,) = (await _conversation(client, issuer, ANA, request)).json()
    assert shown["id"] == message["id"]
    assert shown["file"]["available"] is True
    opened = await _open(client, issuer, ANA, request, message["id"])
    assert opened.status_code == 200
    assert opened.headers["content-type"] == "image/jpeg"
    assert Image.open(io.BytesIO(opened.content)).size == (40, 30)


async def test_at_25_nobody_else_can_open_the_photo_even_with_its_link(
    client: httpx.AsyncClient, issuer: TokenIssuer, engine: AsyncEngine
) -> None:
    request = await _ana_accepts_bruno(client, issuer, engine)
    sent = await _send(
        client, issuer, BRUNO, request, _garden_photo_taken_at_home(), "garden.jpg"
    )
    link = sent.json()["id"]

    # Carla has the link: to her, neither the file nor the conversation exists
    assert (await _open(client, issuer, CARLA, request, link)).status_code == 404
    assert (await _conversation(client, issuer, CARLA, request)).status_code == 404
    # Without signing in, nobody gets anything
    anonymous = await client.get(f"/applications/{request}/files/{link}")
    assert anonymous.status_code == 401


@pytest.mark.parametrize(
    ("data", "name"),
    [
        (b"my address is ...", "notes.txt"),
        (b'<svg xmlns="http://www.w3.org/2000/svg"></svg>', "drawing.svg"),
    ],
    ids=["text", "svg"],
)
async def test_at_25_a_file_that_is_not_an_image_or_a_pdf_is_refused(
    client: httpx.AsyncClient,
    issuer: TokenIssuer,
    engine: AsyncEngine,
    files: MemoryFileStore,
    data: bytes,
    name: str,
) -> None:
    request = await _ana_accepts_bruno(client, issuer, engine)

    refused = await _send(client, issuer, BRUNO, request, data, name)

    assert refused.status_code == 422
    assert files.objects == {}
    assert (await _conversation(client, issuer, ANA, request)).json() == []


async def test_at_25_a_pdf_is_accepted(
    client: httpx.AsyncClient, issuer: TokenIssuer, engine: AsyncEngine
) -> None:
    request = await _ana_accepts_bruno(client, issuer, engine)

    sent = await _send(client, issuer, ANA, request, PDF, "vaccines.pdf")

    opened = await _open(client, issuer, BRUNO, request, sent.json()["id"])
    assert opened.status_code == 200
    assert opened.headers["content-type"] == "application/pdf"
    assert opened.content == PDF


async def test_at_25_the_photo_location_is_removed_before_it_is_shown(
    client: httpx.AsyncClient,
    issuer: TokenIssuer,
    engine: AsyncEngine,
    files: MemoryFileStore,
) -> None:
    request = await _ana_accepts_bruno(client, issuer, engine)
    photo = _garden_photo_taken_at_home()
    assert Image.open(io.BytesIO(photo)).getexif().get_ifd(GPS_IFD)

    sent = await _send(client, issuer, BRUNO, request, photo, "garden.jpg")

    opened = await _open(client, issuer, ANA, request, sent.json()["id"])
    assert not Image.open(io.BytesIO(opened.content)).getexif().get_ifd(GPS_IFD)
    ((stored, _),) = files.objects.values()
    assert not Image.open(io.BytesIO(stored)).getexif().get_ifd(GPS_IFD)


@pytest.mark.parametrize(("who", "action"), [(ANA, "decline"), (BRUNO, "withdraw")])
async def test_at_25_files_close_when_the_request_ends_without_an_adoption(
    client: httpx.AsyncClient,
    issuer: TokenIssuer,
    engine: AsyncEngine,
    who: dict[str, str],
    action: str,
) -> None:
    request = await _ana_accepts_bruno(client, issuer, engine)
    sent = await _send(client, issuer, BRUNO, request, PDF, "citizen-card.pdf")
    await client.post(
        f"/applications/{request}/messages",
        json={"body": "Here is my ID"},
        headers=_bearer(issuer.token(**BRUNO)),
    )

    await _act(client, issuer, who, request, action)

    for side in (ANA, BRUNO):
        closed = await _open(client, issuer, side, request, sent.json()["id"])
        assert closed.status_code == 410
        assert closed.json()["detail"]["code"] == "files_closed"
        # The text of the conversation still reads; the file says it is gone
        file_message, text_message = (
            await _conversation(client, issuer, side, request)
        ).json()
        assert file_message["file"]["available"] is False
        assert text_message["body"] == "Here is my ID"


async def test_at_25_files_stay_open_after_the_adoption(
    client: httpx.AsyncClient, issuer: TokenIssuer, engine: AsyncEngine
) -> None:
    request = await _ana_accepts_bruno(client, issuer, engine)
    sent = await _send(client, issuer, ANA, request, PDF, "vaccines.pdf")

    await _act(client, issuer, ANA, request, "confirm-handover")
    await _act(client, issuer, BRUNO, request, "confirm-handover")

    # The new owner keeps Rex's vaccination record
    opened = await _open(client, issuer, BRUNO, request, sent.json()["id"])
    assert opened.status_code == 200
    (shown,) = (await _conversation(client, issuer, BRUNO, request)).json()
    assert shown["file"]["available"] is True
