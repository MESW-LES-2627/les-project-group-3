"""NotificationRepository through the real database (US-32)."""

from dataclasses import replace

from adoption_factory import NOW, Factory, World, persist_application

from patas_backend.models.notification import (
    Notification,
    NotificationKind,
    NotificationRepository,
    StoredNotification,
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


async def test_add_returns_the_new_notification_as_new(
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
        stored = await NotificationRepository(session).add(received)

    assert stored == StoredNotification(id=received.id, is_new=True)


async def test_a_message_merged_into_an_unread_one_returns_that_one_not_new(
    session_factory: Factory, world: World
) -> None:
    # US-39: the live notice must point at the row that exists, not at a new id.
    # US-33: and it is not new, so no second email is sent for it.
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
        first_stored = await NotificationRepository(session).add(first)
    async with session_factory.begin() as session:
        second_stored = await NotificationRepository(session).add(second)

    assert first_stored == StoredNotification(id=first.id, is_new=True)
    assert second_stored == StoredNotification(id=first.id, is_new=False)


async def test_a_message_after_the_unread_one_was_read_is_new_again(
    session_factory: Factory, world: World
) -> None:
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

    first = new_message()
    async with session_factory.begin() as session:
        await NotificationRepository(session).add(first)
    first.mark_read(NOW)
    async with session_factory.begin() as session:
        await NotificationRepository(session).update(first)

    # When Bruno writes again after Ana read the first one
    later = new_message()
    async with session_factory.begin() as session:
        stored = await NotificationRepository(session).add(later)

    # Then it is a notification of its own, and new
    assert stored == StoredNotification(id=later.id, is_new=True)
