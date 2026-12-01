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
