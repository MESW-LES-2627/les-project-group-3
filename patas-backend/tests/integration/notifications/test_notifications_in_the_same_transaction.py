"""US-32: a notification is written in the transaction of the change that caused it.

A refused accept (409) cannot tell this apart from an after-commit handler, because
the notifier never runs. Here a handler that runs after the notifier first looks for
the notification in the same session, then fails: the row must be there before the
commit and gone after the rollback.
"""

from collections.abc import Awaitable, Callable

import pytest
from adoption_factory import (
    Factory,
    World,
    adoption_dispatcher,
    load,
    owner_of,
    persist_application,
)
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from patas_backend.models.adoption import (
    ApplicationAccepted,
    ApplicationStatus,
    ApplicationSubmitted,
)
from patas_backend.models.events import DomainEvent
from patas_backend.models.notification import NotificationAdded
from patas_backend.services.adoption import AdoptionService
from patas_backend.services.notification_handlers import (
    register_notification_handlers,
)

_COUNT = text("SELECT count(*) FROM patas.notifications")

Handler = Callable[[ApplicationAccepted, AsyncSession], Awaitable[list[DomainEvent]]]


def _count_then_fail(seen: list[int]) -> Handler:
    async def handler(
        event: ApplicationAccepted, session: AsyncSession
    ) -> list[DomainEvent]:
        seen.append(await session.scalar(_COUNT))
        raise RuntimeError("a later handler fails")

    return handler


async def test_the_notification_is_in_the_transaction_and_rolls_back_with_it(
    session_factory: Factory, world: World
) -> None:
    seen: list[int] = []
    dispatcher = adoption_dispatcher()
    register_notification_handlers(dispatcher)
    dispatcher.register(ApplicationAccepted, _count_then_fail(seen))
    service = AdoptionService(session_factory, dispatcher)
    application = await persist_application(
        session_factory, world, applicant=world.bruno
    )

    with pytest.raises(RuntimeError):
        await service.accept(owner_of(world), application.id, None)

    # Written before the commit, in the use case's own session
    assert seen == [1]
    # And undone with the accept
    async with session_factory() as session:
        assert await session.scalar(_COUNT) == 0
    stored = await load(session_factory, application.id)
    assert stored.status is ApplicationStatus.OPEN


async def test_each_notification_written_is_announced_as_an_event(
    session_factory: Factory, world: World
) -> None:
    # US-39: the event that the live notice is sent from
    dispatcher = adoption_dispatcher()
    register_notification_handlers(dispatcher)
    application = await persist_application(
        session_factory, world, applicant=world.bruno
    )

    async with session_factory.begin() as session:
        handled = await dispatcher.dispatch(
            [
                ApplicationSubmitted(
                    application_id=application.id, animal_id=application.animal_id
                )
            ],
            session,
        )
        stored_id = await session.scalar(
            text("SELECT id FROM patas.notifications WHERE recipient_id = :ana"),
            {"ana": world.ana},
        )

    added = [event for event in handled if isinstance(event, NotificationAdded)]
    assert added == [
        NotificationAdded(
            notification_id=stored_id, recipient_id=world.ana, is_new=True
        )
    ]
