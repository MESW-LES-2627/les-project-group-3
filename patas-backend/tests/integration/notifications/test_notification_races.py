"""Opening one notification twice at once (US-32), through the service and the real
database. Same method as the other race tests: hold the row lock, let both opens
queue behind it in a known order, then release it."""

import asyncio
from uuid import UUID

from adoption_factory import (
    NOW,
    Factory,
    World,
    persist_application,
    until_blocked,
)
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncEngine

from patas_backend.models.notification import (
    Notification,
    NotificationKind,
    NotificationRepository,
)
from patas_backend.models.user import User
from patas_backend.services.notifications import NotificationService

_LOCK = text("SELECT id FROM patas.notifications WHERE id = :id FOR UPDATE")


async def _notified(session_factory: Factory, world: World) -> UUID:
    application = await persist_application(
        session_factory, world, applicant=world.bruno
    )
    async with session_factory.begin() as session:
        notification = Notification.about(
            NotificationKind.REQUEST_RECEIVED,
            recipient_id=world.ana,
            application_id=application.id,
            at=NOW,
        )
        await NotificationRepository(session).add(notification)
    return notification.id


async def test_two_opens_at_once_keep_the_first_time(
    engine: AsyncEngine, session_factory: Factory, world: World
) -> None:
    notification = await _notified(session_factory, world)
    ana = User.provision(id=world.ana, name="Ana", email="ana@example.com")
    service = NotificationService(session_factory)

    # Both read it unread, then wait to write behind the holder, in this order
    async with session_factory.begin() as holder:
        await holder.execute(_LOCK, {"id": notification})
        first = asyncio.ensure_future(service.open(ana, notification))
        await until_blocked(engine, 1)
        second = asyncio.ensure_future(service.open(ana, notification))
        await until_blocked(engine, 2)
    first_view = await asyncio.wait_for(first, timeout=10)
    second_view = await asyncio.wait_for(second, timeout=10)

    assert first_view is not None and second_view is not None
    assert first_view.read_at is not None
    assert second_view.read_at == first_view.read_at
