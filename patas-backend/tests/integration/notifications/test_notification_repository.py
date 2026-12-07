"""NotificationRepository through the real database (US-32)."""

from dataclasses import replace

from adoption_factory import NOW, Factory, World, persist_application

from patas_backend.models.notification import (
    Notification,
    NotificationKind,
    NotificationRepository,
)


async def test_an_update_only_touches_the_recipients_own_notification(
    session_factory: Factory, world: World
) -> None:
    application = await persist_application(
        session_factory, world, applicant=world.bruno
    )
    anas = Notification.about(
        NotificationKind.REQUEST_RECEIVED,
        recipient_id=world.ana,
        application_id=application.id,
        at=NOW,
    )
    async with session_factory.begin() as session:
        await NotificationRepository(session).add(anas)

    # When Ana's notification is marked read on behalf of Bruno
    claimed = replace(anas, recipient_id=world.bruno)
    claimed.mark_read(NOW)
    async with session_factory.begin() as session:
        await NotificationRepository(session).update(claimed)

    # Then Ana's stays unread
    async with session_factory() as session:
        stored = await NotificationRepository(session).get(anas.id, world.ana)
    assert stored is not None
    assert stored.read_at is None


async def test_add_returns_the_id_of_the_new_notification(
    session_factory: Factory, world: World
) -> None:
    application = await persist_application(
        session_factory, world, applicant=world.bruno
    )
    received = Notification.about(
        NotificationKind.REQUEST_RECEIVED,
        recipient_id=world.ana,
        application_id=application.id,
        at=NOW,
    )

    async with session_factory.begin() as session:
        stored_id = await NotificationRepository(session).add(received)

    assert stored_id == received.id


async def test_a_message_merged_into_an_unread_one_returns_that_ones_id(
    session_factory: Factory, world: World
) -> None:
    # US-39: the live notice must point at the row that exists, not at a new id
    application = await persist_application(
        session_factory, world, applicant=world.bruno
    )

    def new_message() -> Notification:
        return Notification.about(
            NotificationKind.MESSAGE_POSTED,
            recipient_id=world.ana,
            application_id=application.id,
            at=NOW,
        )

    first, second = new_message(), new_message()
    async with session_factory.begin() as session:
        first_id = await NotificationRepository(session).add(first)
    async with session_factory.begin() as session:
        second_id = await NotificationRepository(session).add(second)

    assert first_id == first.id
    assert second_id == first.id
