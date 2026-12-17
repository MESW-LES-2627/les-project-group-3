from dataclasses import replace
from typing import Any
from uuid import UUID

from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from patas_backend.models.adoption import (
    CLOSE_REASON_SUSPENDED,
    AdoptionApplication,
    AdoptionApplicationRepository,
    ApplicationRemovedByAdmin,
)
from patas_backend.models.animal import Animal, AnimalRepository
from patas_backend.models.conversation import MessageView
from patas_backend.models.events import DomainEvent
from patas_backend.models.report import (
    ActiveReportExists,
    Report,
    ReportDismissed,
    ReportRepository,
    ReportResolved,
    UserReportCounts,
)
from patas_backend.models.user import User, UserRepository
from patas_backend.services.conversation import FileDownload
from patas_backend.services.events import EventDispatcher
from patas_backend.services.file_store import FileStore, FilesUnavailable

_ACTIVE_INDEXES = {
    "reports_one_active_animal_per_reporter_idx",
    "reports_one_active_request_per_reporter_idx",
    "reports_one_active_conversation_per_reporter_idx",
}
_TARGET_FOREIGN_KEYS = {
    "reports_reported_animal_id_fkey",
    "reports_reported_request_id_fkey",
    "reports_reported_conversation_id_fkey",
}


def _violates(error: IntegrityError, constraints: set[str]) -> bool:
    driver_error = error.orig.__cause__ if error.orig else None
    return getattr(driver_error, "constraint_name", None) in constraints


class ReportService:
    """Report use cases. Each submission owns its transaction."""

    def __init__(
        self,
        session_factory: async_sessionmaker[AsyncSession],
        dispatcher: EventDispatcher,
        file_store: FileStore | None = None,
    ) -> None:
        self._session_factory = session_factory
        self._dispatcher = dispatcher
        self._file_store = file_store

    async def submit(self, report: Report) -> Report | None:
        """Save an eligible report; return None if its target is not reportable."""
        try:
            async with self._session_factory.begin() as session:
                repository = ReportRepository(session)
                if not await repository.can_report(report):
                    return None
                return await repository.add(report)
        except IntegrityError as error:
            if _violates(error, _ACTIVE_INDEXES):
                raise ActiveReportExists from error
            if _violates(error, _TARGET_FOREIGN_KEYS):
                return None
            raise

    async def active_targets(self, reporter_id: UUID) -> list[tuple[str, UUID]]:
        async with self._session_factory.begin() as session:
            return await ReportRepository(session).active_targets(reporter_id)

    async def pending_listing_reports(self) -> list[dict[str, object]]:
        async with self._session_factory.begin() as session:
            return await ReportRepository(session).pending_listing_reports()

    async def pending_listing_report(self, report_id: UUID) -> dict[str, object] | None:
        async with self._session_factory.begin() as session:
            return await ReportRepository(session).pending_listing_report(report_id)

    async def remove_reported_listing(
        self, report_id: UUID, reason: str
    ) -> Animal | None:
        """Remove the reported listing, close its open requests, and resolve reports."""
        async with self._session_factory.begin() as session:
            reports = ReportRepository(session)
            animal_id = await reports.pending_listing_animal_id(report_id)
            if animal_id is None:
                return None

            animals = AnimalRepository(session)
            animal = await animals.get_for_update(animal_id)
            if animal is None or animal.is_removed_by_admin:
                return None
            if await reports.pending_listing_animal_id(report_id) != animal.id:
                return None

            animal.remove_by_admin(reason)
            await animals.update(animal)
            resolved = await reports.resolve_active_listing_reports(animal.id)
            pending_events: list[DomainEvent] = [
                *animal.pull_events(),
                *(
                    ReportResolved(report_id=rid, reporter_id=uid)
                    for rid, uid in resolved
                ),
            ]
            events = await self._dispatcher.dispatch(pending_events, session)

        await self._dispatcher.publish(events)
        return animal

    async def dismiss_listing_report(self, report_id: UUID) -> bool:
        """The admin decides a listing report needs no action; the listing stays."""
        async with self._session_factory.begin() as session:
            reporter_id = await ReportRepository(
                session
            ).dismiss_pending_listing_report(report_id)
            if reporter_id is None:
                return False
            events = await self._dispatcher.dispatch(
                [ReportDismissed(report_id=report_id, reporter_id=reporter_id)],
                session,
            )
        await self._dispatcher.publish(events)
        return True

    async def dismiss_request_report(self, report_id: UUID) -> bool:
        """The admin decides a request report needs no action; the request stays."""
        async with self._session_factory.begin() as session:
            reporter_id = await ReportRepository(
                session
            ).dismiss_pending_request_report(report_id)
            if reporter_id is None:
                return False
            events = await self._dispatcher.dispatch(
                [ReportDismissed(report_id=report_id, reporter_id=reporter_id)],
                session,
            )
        await self._dispatcher.publish(events)
        return True

    async def dismiss_message_report(self, report_id: UUID) -> bool:
        """The admin decides a message report needs no action; the request stays."""
        async with self._session_factory.begin() as session:
            reporter_id = await ReportRepository(
                session
            ).dismiss_pending_message_report(report_id)
            if reporter_id is None:
                return False
            events = await self._dispatcher.dispatch(
                [ReportDismissed(report_id=report_id, reporter_id=reporter_id)],
                session,
            )
        await self._dispatcher.publish(events)
        return True

    async def remove_reported_request(
        self, report_id: UUID, reason: str
    ) -> AdoptionApplication | None:
        """Remove a request from a request report and resolve active reports."""
        return await self._remove_reported_application(
            report_id, reason, from_message=False
        )

    async def remove_reported_message_request(
        self, report_id: UUID, reason: str
    ) -> AdoptionApplication | None:
        """Remove a request from a message report and resolve active reports."""
        return await self._remove_reported_application(
            report_id, reason, from_message=True
        )

    async def _remove_reported_application(
        self, report_id: UUID, reason: str, *, from_message: bool
    ) -> AdoptionApplication | None:
        async with self._session_factory.begin() as session:
            reports = ReportRepository(session)
            lookup = (
                reports.pending_message_application_id
                if from_message
                else reports.pending_request_application_id
            )
            application_id = await lookup(report_id)
            if application_id is None:
                return None

            applications = AdoptionApplicationRepository(session)
            application = await applications.get_for_update(application_id)
            if application is None or application.is_removed_by_admin:
                return None
            if await lookup(report_id) != application.id:
                return None

            application.remove_by_admin(reason)
            await applications.update(application)
            resolved = await reports.resolve_active_application_reports(application.id)
            reporter_ids = frozenset(uid for _, uid in resolved)
            pending_events: list[DomainEvent] = [
                replace(event, exclude_recipient_ids=reporter_ids)
                if isinstance(event, ApplicationRemovedByAdmin)
                else event
                for event in application.pull_events()
            ]
            pending_events.extend(
                ReportResolved(report_id=rid, reporter_id=uid) for rid, uid in resolved
            )
            events = await self._dispatcher.dispatch(pending_events, session)

        await self._dispatcher.publish(events)
        return application

    async def pending_request_reports(self) -> list[dict[str, object]]:
        async with self._session_factory.begin() as session:
            return await ReportRepository(session).pending_request_reports()

    async def pending_request_report(self, report_id: UUID) -> dict[str, object] | None:
        async with self._session_factory.begin() as session:
            return await ReportRepository(session).pending_request_report(report_id)

    async def pending_message_reports(self) -> list[dict[str, Any]]:
        async with self._session_factory.begin() as session:
            return await ReportRepository(session).pending_message_reports()

    async def pending_message_report(self, report_id: UUID) -> dict[str, Any] | None:
        async with self._session_factory.begin() as session:
            report = await ReportRepository(session).pending_message_report(report_id)
        if report is None:
            return None
        return {key: value for key, value in report.items() if key != "messages"} | {
            "messages": [
                self._message_response(report_id, message)
                for message in report["messages"]
            ]
        }

    async def open_message_attachment(
        self, report_id: UUID, message_id: UUID
    ) -> FileDownload | None:
        async with self._session_factory.begin() as session:
            message = await ReportRepository(session).pending_message_file(
                report_id, message_id
            )
        if (
            message is None
            or message.file_key is None
            or message.file_name is None
            or message.content_type is None
        ):
            return None
        if self._file_store is None:
            raise FilesUnavailable("file storage is not configured")
        data = await self._file_store.get(message.file_key)
        if data is None:
            return None
        return FileDownload(
            data=data,
            content_type=message.content_type,
            name=message.file_name,
        )

    async def user_report_counts(self, user_id: UUID) -> UserReportCounts | None:
        async with self._session_factory.begin() as session:
            return await ReportRepository(session).user_report_counts(user_id)

    async def suspend_user(self, user_id: UUID) -> User | None:
        """Suspend user_id, close their active requests, and resolve active reports."""
        async with self._session_factory.begin() as session:
            users = UserRepository(session)
            user = await users.find_for_update(user_id)
            if user is None:
                return None

            user.suspend()
            saved = await users.update(user)

            applications = AdoptionApplicationRepository(session)
            # Lock order: users -> animals -> adoption_applications. Holding the
            # user row prevents new requests involving this user from slipping in
            # while we lock the affected animals and close active applications.
            animal_ids = await applications.list_active_animal_ids_involving_user(
                user.id
            )
            await AnimalRepository(session).lock_many_for_update(animal_ids)

            pending_events: list[DomainEvent] = user.pull_events()
            for application in await applications.list_active_involving_user_for_update(
                user.id
            ):
                application.close(reason=CLOSE_REASON_SUSPENDED)
                await applications.update(application)
                pending_events.extend(application.pull_events())

            resolved = await ReportRepository(
                session
            ).resolve_active_reports_against_user(user.id)
            pending_events.extend(
                ReportResolved(report_id=rid, reporter_id=uid) for rid, uid in resolved
            )
            events = await self._dispatcher.dispatch(pending_events, session)

        await self._dispatcher.publish(events)
        return saved

    @staticmethod
    def _message_response(report_id: UUID, message: MessageView) -> dict[str, object]:
        attachment_url = (
            f"/admin/reports/messages/{report_id}/files/{message.id}"
            if message.file_key is not None
            else None
        )
        return {
            "id": message.id,
            "kind": message.kind,
            "body": message.body,
            "sender": {
                "id": message.sender_id,
                "display_name": message.sender_name,
                "username": message.sender_username,
            },
            "sent_at": message.sent_at,
            "file_name": message.file_name,
            "file_size": message.file_size,
            "content_type": message.content_type,
            "attachment_url": attachment_url,
        }
