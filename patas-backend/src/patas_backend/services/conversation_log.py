from datetime import UTC, date, datetime
from uuid import UUID

from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from patas_backend.models.adoption import (
    AdoptionApplication,
    AdoptionApplicationRepository,
    ApplicationUnauthorized,
)
from patas_backend.models.conversation import LogEntry, LogEntryRepository
from patas_backend.models.user import User
from patas_backend.services.locking import lock_animal_and_application


def _has_log(application: AdoptionApplication | None, actor: User) -> bool:
    """A side has a log exactly where it has a conversation: on a request it is part
    of that was accepted at some point. To anyone else the log does not exist."""
    return (
        application is not None
        and application.is_participant(actor.id)
        and application.has_conversation
    )


class LogService:
    """Private log use cases (US-38). Each one owns its transaction.

    The log belongs to one person, so nothing is dispatched or announced live: no one
    else is ever told about it.
    """

    def __init__(self, session_factory: async_sessionmaker[AsyncSession]) -> None:
        self._session_factory = session_factory

    async def read(self, actor: User, application_id: UUID) -> list[LogEntry] | None:
        """The caller's own entries, newest date first. None if there is no log."""
        async with self._session_factory() as session:
            application = await AdoptionApplicationRepository(session).get_by_id(
                application_id
            )
            if not _has_log(application, actor):
                return None
            return await LogEntryRepository(session).list_for(application_id, actor.id)

    async def write(
        self, actor: User, application_id: UUID, entry_date: date, body: str
    ) -> LogEntry | None:
        """A new entry in the caller's log.

        None if there is no log. Raises InvalidTransition once the request ended, or
        InvalidLogEntry for a blank or too long text.
        """
        async with self._session_factory.begin() as session:
            # The same lock order as every adoption use case (ADR 0017, decision 8):
            # a decline and a write take turns, so no entry lands after the end.
            application = await lock_animal_and_application(session, application_id)
            if application is None or not _has_log(application, actor):
                return None
            entry = application.write_log(actor.id, entry_date, body, datetime.now(UTC))
            await LogEntryRepository(session).add(entry)
            return entry

    async def revise(
        self,
        actor: User,
        application_id: UUID,
        entry_id: UUID,
        entry_date: date,
        body: str,
    ) -> LogEntry | None:
        """One of the caller's entries with a new date and text.

        None if there is no log or the entry is not the caller's in this request.
        Raises InvalidTransition once the request ended, or InvalidLogEntry.
        """
        async with self._session_factory.begin() as session:
            application = await lock_animal_and_application(session, application_id)
            if application is None or not _has_log(application, actor):
                return None
            entries = LogEntryRepository(session)
            entry = await entries.get(entry_id)
            if entry is None:
                return None
            try:
                revised = application.revise_log(
                    actor.id, entry, entry_date, body, datetime.now(UTC)
                )
            except ApplicationUnauthorized:
                # Someone else's entry looks like one that does not exist (ADR 0020).
                return None
            await entries.update(revised)
            return revised

    async def erase(self, actor: User, application_id: UUID, entry_id: UUID) -> bool:
        """Delete one of the caller's entries. False if there is no such entry for
        the caller. Raises InvalidTransition once the request ended."""
        async with self._session_factory.begin() as session:
            application = await lock_animal_and_application(session, application_id)
            if application is None or not _has_log(application, actor):
                return False
            entries = LogEntryRepository(session)
            entry = await entries.get(entry_id)
            if entry is None:
                return False
            try:
                application.erase_log(actor.id, entry)
            except ApplicationUnauthorized:
                return False
            await entries.delete(entry.id)
            return True
