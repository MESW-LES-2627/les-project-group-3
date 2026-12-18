"""US-43: the list of the caller's conversations, read from the real database.

Ana owns Rex and Luna, Bruno owns Max. Each request is for its own animal, so any
number of them can be accepted at once.
"""

from datetime import UTC, datetime, timedelta
from uuid import UUID

from adoption_endpoint import ANA, BRUNO, CARLA, S, _request, _save, _seed_animal
from sqlalchemy.ext.asyncio import AsyncEngine, async_sessionmaker

from patas_backend.models.adoption import AdoptionApplication
from patas_backend.models.animal import Animal, AnimalRepository, Species
from patas_backend.models.conversation import (
    Attachment,
    ConversationRole,
    ConversationSummary,
    ConversationSummaryRepository,
    Message,
    MessageKind,
    MessageRepository,
)

T0 = datetime(2026, 12, 1, 9, 0, tzinfo=UTC)
PHOTO = Attachment(
    kind=MessageKind.PHOTO,
    key="conversations/secret/1.jpg",
    name="garden.jpg",
    size=1000,
    content_type="image/jpeg",
)


async def _bruno_animal(engine: AsyncEngine, name: str) -> Animal:
    animal = Animal.publish(owner_id=UUID(BRUNO["sub"]), name=name, species=Species.DOG)
    async with async_sessionmaker(engine).begin() as session:
        await AnimalRepository(session).add(animal)
    return animal


async def _write(
    engine: AsyncEngine,
    request: AdoptionApplication,
    who: dict[str, str],
    body: str,
    at: datetime,
) -> None:
    message = Message.write(
        application_id=request.id, sender_id=UUID(who["sub"]), body=body, at=at
    )
    async with async_sessionmaker(engine).begin() as session:
        await MessageRepository(session).add(message)


async def _list(engine: AsyncEngine, who: dict[str, str]) -> list[ConversationSummary]:
    async with async_sessionmaker(engine)() as session:
        return await ConversationSummaryRepository(session).list_for(UUID(who["sub"]))


async def test_each_side_sees_the_other_person_and_its_own_role(
    engine: AsyncEngine,
) -> None:
    rex = await _seed_animal(engine, "Rex", "reserve")
    request = _request(rex, BRUNO, S.ACCEPTED, accepted_at=T0)
    await _save(engine, request)

    [as_owner] = await _list(engine, ANA)
    [as_applicant] = await _list(engine, BRUNO)

    assert as_owner.application_id == request.id
    assert as_owner.animal_name == "Rex"
    assert as_owner.my_role is ConversationRole.OWNER
    assert (as_owner.other_name, as_owner.other_username) == ("Bruno", "bruno")
    assert as_applicant.my_role is ConversationRole.APPLICANT
    assert as_applicant.other_name == "Ana"
    assert as_owner.status is S.ACCEPTED
    assert as_owner.accepted_at == T0


async def test_the_last_message_is_the_newest_one(engine: AsyncEngine) -> None:
    rex = await _seed_animal(engine, "Rex", "reserve")
    request = _request(rex, BRUNO, S.ACCEPTED, accepted_at=T0)
    await _save(engine, request)
    await _write(engine, request, BRUNO, "First", T0 + timedelta(minutes=1))
    await _write(engine, request, ANA, "Saturday works", T0 + timedelta(minutes=5))

    [summary] = await _list(engine, BRUNO)

    assert summary.last_message is not None
    assert summary.last_message.kind is MessageKind.TEXT
    assert summary.last_message.body == "Saturday works"
    assert summary.last_message.sent_at == T0 + timedelta(minutes=5)


async def test_a_file_as_last_message_has_its_kind_and_no_text(
    engine: AsyncEngine,
) -> None:
    rex = await _seed_animal(engine, "Rex", "reserve")
    request = _request(rex, BRUNO, S.ACCEPTED, accepted_at=T0)
    await _save(engine, request)
    message = Message.share(
        application_id=request.id,
        sender_id=UUID(BRUNO["sub"]),
        attachment=PHOTO,
        at=T0 + timedelta(minutes=1),
    )
    async with async_sessionmaker(engine).begin() as session:
        await MessageRepository(session).add(message)

    [summary] = await _list(engine, ANA)

    assert summary.last_message is not None
    assert summary.last_message.kind is MessageKind.PHOTO
    assert summary.last_message.body is None


async def test_a_conversation_without_messages_has_no_last_message(
    engine: AsyncEngine,
) -> None:
    rex = await _seed_animal(engine, "Rex", "reserve")
    await _save(engine, _request(rex, BRUNO, S.ACCEPTED, accepted_at=T0))

    [summary] = await _list(engine, ANA)

    assert summary.last_message is None


async def test_only_requests_that_reached_a_conversation_appear(
    engine: AsyncEngine,
) -> None:
    rex = await _seed_animal(engine, "Rex", "reserve")
    luna = await _seed_animal(engine, "Luna")
    bobi = await _seed_animal(engine, "Bobi")
    toby = await _seed_animal(engine, "Toby")
    accepted = _request(rex, BRUNO, S.ACCEPTED, accepted_at=T0)
    # Declined after a conversation: it keeps accepted_at and stays, as ended.
    ended = _request(luna, BRUNO, S.DECLINED, accepted_at=T0)
    never_accepted = _request(bobi, BRUNO, S.DECLINED)
    await _save(
        engine,
        accepted,
        ended,
        never_accepted,
        _request(toby, BRUNO, S.OPEN),
        _request(toby, CARLA, S.CLOSED),
    )

    summaries = await _list(engine, ANA)

    assert {s.application_id for s in summaries} == {accepted.id, ended.id}


async def test_nobody_sees_another_persons_conversations(engine: AsyncEngine) -> None:
    rex = await _seed_animal(engine, "Rex", "reserve")
    await _save(engine, _request(rex, BRUNO, S.ACCEPTED, accepted_at=T0))

    assert await _list(engine, CARLA) == []


async def test_most_recent_activity_comes_first_in_both_roles(
    engine: AsyncEngine,
) -> None:
    # Ana owns Rex (Bruno asked) and Luna (Carla asked), and asked for Bruno's Max.
    rex = await _seed_animal(engine, "Rex", "reserve")
    luna = await _seed_animal(engine, "Luna", "reserve")
    max_ = await _bruno_animal(engine, "Max")
    quiet = _request(rex, BRUNO, S.ACCEPTED, accepted_at=T0 + timedelta(hours=3))
    talked = _request(luna, CARLA, S.ACCEPTED, accepted_at=T0)
    mine = _request(max_, ANA, S.ACCEPTED, accepted_at=T0 + timedelta(hours=1))
    await _save(engine, quiet, talked, mine)
    # A message counts as activity; without one, the acceptance does.
    await _write(engine, talked, CARLA, "Hi", T0 + timedelta(hours=5))

    summaries = await _list(engine, ANA)

    assert [s.application_id for s in summaries] == [talked.id, quiet.id, mine.id]
    assert [s.my_role for s in summaries] == [
        ConversationRole.OWNER,
        ConversationRole.OWNER,
        ConversationRole.APPLICANT,
    ]
