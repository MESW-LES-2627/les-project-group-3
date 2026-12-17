from typing import Any
from uuid import UUID

from sqlalchemy import Row, text
from sqlalchemy.ext.asyncio import AsyncSession

from patas_backend.models.conversation import (
    MessageKind,
    MessageRepository,
    MessageView,
)
from patas_backend.models.report.events import ReportResolved
from patas_backend.models.report.report import Report, ReportStatus, UserReportCounts

_INSERT = text(
    """
    INSERT INTO patas.reports
        (id, reporter_id, reason, reported_animal_id, reported_request_id,
         reported_conversation_id)
    VALUES
        (:id, :reporter_id, :reason, :reported_animal_id, :reported_request_id,
         :reported_conversation_id)
    RETURNING id, reporter_id, reason, reported_animal_id, reported_request_id,
              reported_conversation_id, status, created_at
    """
)
_ANIMAL_CAN_BE_REPORTED = text(
    """
    SELECT a.id
    FROM patas.animals a
    JOIN patas.users u ON u.id = a.owner_id
    WHERE a.id = :id
      AND NOT a.is_removed_by_admin
      AND NOT u.is_suspended
    FOR KEY SHARE OF a
    """
)
_PENDING_LISTING_ANIMAL_ID = text(
    """
    SELECT reported_animal_id
    FROM patas.reports
    WHERE id = :report_id
      AND status = 'pending'
      AND reported_animal_id IS NOT NULL
    """
)
_RESOLVE_ACTIVE_LISTING_REPORTS = text(
    """
    UPDATE patas.reports
    SET status = 'resolved'
    WHERE reported_animal_id = :animal_id
      AND status IN ('pending', 'under_review')
    RETURNING id, reporter_id
    """
)
_DISMISS_PENDING_LISTING_REPORT = text(
    """
    UPDATE patas.reports
    SET status = 'dismissed'
    WHERE id = :report_id
      AND status = 'pending'
      AND reported_animal_id IS NOT NULL
    RETURNING reporter_id
    """
)
_PENDING_REQUEST_APPLICATION_ID = text(
    """
    SELECT reported_request_id
    FROM patas.reports
    WHERE id = :report_id
      AND status = 'pending'
      AND reported_request_id IS NOT NULL
    """
)
_PENDING_MESSAGE_APPLICATION_ID = text(
    """
    SELECT reported_conversation_id
    FROM patas.reports
    WHERE id = :report_id
      AND status = 'pending'
      AND reported_conversation_id IS NOT NULL
    """
)
_RESOLVE_ACTIVE_APPLICATION_REPORTS = text(
    """
    UPDATE patas.reports
    SET status = 'resolved'
    WHERE status IN ('pending', 'under_review')
      AND (
          reported_request_id = :application_id
          OR reported_conversation_id = :application_id
      )
    RETURNING id, reporter_id
    """
)
_RESOLVE_ACTIVE_REPORTS_AGAINST_USER = text(
    """
    UPDATE patas.reports AS r
    SET status = 'resolved'
    WHERE r.status IN ('pending', 'under_review')
      AND (
          r.reported_animal_id IN (
              SELECT id FROM patas.animals WHERE owner_id = :user_id
          )
          OR EXISTS (
              SELECT 1
              FROM patas.adoption_applications AS app
              WHERE app.id = COALESCE(
                  r.reported_request_id, r.reported_conversation_id
              )
                AND (
                    (r.reporter_id = app.owner_id AND app.applicant_id = :user_id)
                    OR (r.reporter_id = app.applicant_id AND app.owner_id = :user_id)
                )
          )
      )
    RETURNING r.id, r.reporter_id
    """
)
_DISMISS_PENDING_REQUEST_REPORT = text(
    """
    UPDATE patas.reports
    SET status = 'dismissed'
    WHERE id = :report_id
      AND status = 'pending'
      AND reported_request_id IS NOT NULL
    RETURNING reporter_id
    """
)
_DISMISS_PENDING_MESSAGE_REPORT = text(
    """
    UPDATE patas.reports
    SET status = 'dismissed'
    WHERE id = :report_id
      AND status = 'pending'
      AND reported_conversation_id IS NOT NULL
    RETURNING reporter_id
    """
)
_APPLICATION = text(
    """
    SELECT owner_id, applicant_id, accepted_at
    FROM patas.adoption_applications
    WHERE id = :id
      AND NOT is_removed_by_admin
    FOR KEY SHARE
    """
)
_ACTIVE_TARGETS = text(
    """
    SELECT 'animal' AS type, reported_animal_id AS id
    FROM patas.reports
    WHERE reporter_id = :reporter_id
      AND status IN ('pending', 'under_review')
      AND reported_animal_id IS NOT NULL
    UNION ALL
    SELECT 'request' AS type, reported_request_id AS id
    FROM patas.reports
    WHERE reporter_id = :reporter_id
      AND status IN ('pending', 'under_review')
      AND reported_request_id IS NOT NULL
    UNION ALL
    SELECT 'conversation' AS type, reported_conversation_id AS id
    FROM patas.reports
    WHERE reporter_id = :reporter_id
      AND status IN ('pending', 'under_review')
      AND reported_conversation_id IS NOT NULL
    """
)
_PENDING_LISTING_REPORTS = text(
    """
    SELECT r.id, r.reason, r.created_at,
           reporter.id AS reporter_id, reporter.name AS reporter_name,
           reporter.username AS reporter_username,
           animal.id AS animal_id, animal.name AS animal_name
    FROM patas.reports AS r
    JOIN patas.users AS reporter ON reporter.id = r.reporter_id
    JOIN patas.animals AS animal ON animal.id = r.reported_animal_id
    WHERE r.status = 'pending'
      AND r.reported_animal_id IS NOT NULL
    ORDER BY r.created_at ASC, r.id ASC
    """
)
_PENDING_LISTING_REPORT = text(
    """
    SELECT r.id, r.reason, r.created_at,
           reporter.id AS reporter_id, reporter.name AS reporter_name,
           reporter.username AS reporter_username,
           reported.id AS reported_user_id, reported.name AS reported_user_name,
           reported.username AS reported_user_username,
           animal.id AS animal_id, animal.name AS animal_name,
           animal.special_care_notes, animal.other_details, animal.photo_urls
    FROM patas.reports AS r
    JOIN patas.users AS reporter ON reporter.id = r.reporter_id
    JOIN patas.animals AS animal ON animal.id = r.reported_animal_id
    JOIN patas.users AS reported ON reported.id = animal.owner_id
    WHERE r.id = :report_id
      AND r.status = 'pending'
      AND r.reported_animal_id IS NOT NULL
    """
)
_PENDING_REQUEST_REPORTS = text(
    """
    SELECT r.id, r.reason, r.created_at,
           reporter.id AS reporter_id, reporter.name AS reporter_name,
           reporter.username AS reporter_username,
           reported.id AS reported_user_id, reported.name AS reported_user_name,
           reported.username AS reported_user_username,
           application.applicant_note, application.owner_note,
           animal.name AS animal_name,
           application.status AS application_status
    FROM patas.reports AS r
    JOIN patas.users AS reporter ON reporter.id = r.reporter_id
    JOIN patas.adoption_applications AS application
      ON application.id = r.reported_request_id
    JOIN patas.users AS reported
      ON reported.id = CASE
          WHEN r.reporter_id = application.owner_id THEN application.applicant_id
          ELSE application.owner_id
      END
    JOIN patas.animals AS animal ON animal.id = application.animal_id
    WHERE r.status = 'pending'
      AND r.reported_request_id IS NOT NULL
    ORDER BY r.created_at ASC, r.id ASC
    """
)
_PENDING_REQUEST_REPORT = text(
    """
    SELECT r.id, r.reason, r.created_at,
           reporter.id AS reporter_id, reporter.name AS reporter_name,
           reporter.username AS reporter_username,
           reported.id AS reported_user_id, reported.name AS reported_user_name,
           reported.username AS reported_user_username,
           application.applicant_note, application.owner_note,
           animal.name AS animal_name,
           application.status AS application_status
    FROM patas.reports AS r
    JOIN patas.users AS reporter ON reporter.id = r.reporter_id
    JOIN patas.adoption_applications AS application
      ON application.id = r.reported_request_id
    JOIN patas.users AS reported
      ON reported.id = CASE
          WHEN r.reporter_id = application.owner_id THEN application.applicant_id
          ELSE application.owner_id
      END
    JOIN patas.animals AS animal ON animal.id = application.animal_id
    WHERE r.id = :report_id
      AND r.status = 'pending'
      AND r.reported_request_id IS NOT NULL
    """
)
_PENDING_MESSAGE_REPORTS = text(
    """
    SELECT r.id, r.reason, r.created_at,
           reporter.id AS reporter_id, reporter.name AS reporter_name,
           reporter.username AS reporter_username,
           animal.name AS animal_name
    FROM patas.reports AS r
    JOIN patas.users AS reporter ON reporter.id = r.reporter_id
    JOIN patas.adoption_applications AS application
      ON application.id = r.reported_conversation_id
    JOIN patas.animals AS animal ON animal.id = application.animal_id
    WHERE r.status = 'pending'
      AND r.reported_conversation_id IS NOT NULL
    ORDER BY r.created_at ASC, r.id ASC
    """
)
_PENDING_MESSAGE_REPORT = text(
    """
    SELECT r.id, r.reason, r.created_at,
           reporter.id AS reporter_id, reporter.name AS reporter_name,
           reporter.username AS reporter_username,
           reported.id AS reported_user_id, reported.name AS reported_user_name,
           reported.username AS reported_user_username,
           application.id AS application_id, animal.name AS animal_name
    FROM patas.reports AS r
    JOIN patas.users AS reporter ON reporter.id = r.reporter_id
    JOIN patas.adoption_applications AS application
      ON application.id = r.reported_conversation_id
    JOIN patas.users AS reported
      ON reported.id = CASE
          WHEN r.reporter_id = application.owner_id THEN application.applicant_id
          ELSE application.owner_id
      END
    JOIN patas.animals AS animal ON animal.id = application.animal_id
    WHERE r.id = :report_id
      AND r.status = 'pending'
      AND r.reported_conversation_id IS NOT NULL
    """
)
_PENDING_MESSAGE_FILE = text(
    """
    SELECT m.id, m.application_id, m.sender_id, reporter.name AS sender_name,
           reporter.username AS sender_username, m.kind, m.body, m.sent_at,
           m.file_name, m.file_size, m.content_type, m.file_key
    FROM patas.messages AS m
    JOIN patas.users AS reporter ON reporter.id = m.sender_id
    JOIN patas.reports AS r
      ON r.reported_conversation_id = m.application_id
    WHERE r.id = :report_id
      AND r.status = 'pending'
      AND r.reported_conversation_id IS NOT NULL
      AND m.id = :message_id
    """
)
_USER_REPORT_COUNTS = text(
    """
    SELECT
        u.id,
        COUNT(r.id) AS total,
        COUNT(r.id) FILTER (WHERE r.status IN ('pending', 'under_review')) AS pending,
        COUNT(r.id) FILTER (WHERE r.status = 'resolved') AS resolved,
        COUNT(r.id) FILTER (WHERE r.status = 'dismissed') AS dismissed
    FROM patas.users AS u
    LEFT JOIN (
        SELECT r.id, r.status, animal.owner_id AS reported_user_id
        FROM patas.reports AS r
        JOIN patas.animals AS animal ON animal.id = r.reported_animal_id
        UNION ALL
        SELECT r.id, r.status,
               CASE
                   WHEN r.reporter_id = app.owner_id THEN app.applicant_id
                   ELSE app.owner_id
               END AS reported_user_id
        FROM patas.reports AS r
        JOIN patas.adoption_applications AS app
          ON app.id = COALESCE(r.reported_request_id, r.reported_conversation_id)
        WHERE (
            r.reported_request_id IS NOT NULL
            OR r.reported_conversation_id IS NOT NULL
        )
          AND r.reporter_id IN (app.owner_id, app.applicant_id)
    ) AS r ON r.reported_user_id = u.id
    WHERE u.id = :user_id
    GROUP BY u.id
    """
)


def _from_row(row: Row[Any]) -> Report:
    return Report(
        id=row.id,
        reporter_id=row.reporter_id,
        reason=row.reason,
        reported_animal_id=row.reported_animal_id,
        reported_request_id=row.reported_request_id,
        reported_conversation_id=row.reported_conversation_id,
        status=ReportStatus(row.status),
        created_at=row.created_at,
    )


def _reported_user_dict(row: Row[Any]) -> dict[str, Any]:
    return {
        "id": row.reported_user_id,
        "display_name": row.reported_user_name,
        "username": row.reported_user_username,
    }


class ReportRepository:
    """Persistence for reports. The caller owns the transaction."""

    def __init__(self, session: AsyncSession) -> None:
        self._session = session

    async def can_report(self, report: Report) -> bool:
        """Only report existing animals or requests the caller participates in.

        A conversation target additionally has to have been accepted at some point.
        """
        if report.reported_animal_id is not None:
            return bool(
                await self._session.scalar(
                    _ANIMAL_CAN_BE_REPORTED, {"id": report.reported_animal_id}
                )
            )

        application_id = report.reported_request_id or report.reported_conversation_id
        row = (
            await self._session.execute(_APPLICATION, {"id": application_id})
        ).first()
        if row is None or report.reporter_id not in (row.owner_id, row.applicant_id):
            return False
        return report.reported_conversation_id is None or row.accepted_at is not None

    async def add(self, report: Report) -> Report:
        row = (
            await self._session.execute(
                _INSERT,
                {
                    "id": report.id,
                    "reporter_id": report.reporter_id,
                    "reason": report.reason,
                    "reported_animal_id": report.reported_animal_id,
                    "reported_request_id": report.reported_request_id,
                    "reported_conversation_id": report.reported_conversation_id,
                },
            )
        ).one()
        return _from_row(row)

    async def active_targets(self, reporter_id: UUID) -> list[tuple[str, UUID]]:
        rows = await self._session.execute(
            _ACTIVE_TARGETS, {"reporter_id": reporter_id}
        )
        return [(row.type, row.id) for row in rows]

    async def pending_listing_animal_id(self, report_id: UUID) -> UUID | None:
        return await self._session.scalar(
            _PENDING_LISTING_ANIMAL_ID, {"report_id": report_id}
        )

    async def resolve_active_listing_reports(
        self, animal_id: UUID
    ) -> list[ReportResolved]:
        rows = await self._session.execute(
            _RESOLVE_ACTIVE_LISTING_REPORTS, {"animal_id": animal_id}
        )
        return [
            ReportResolved(report_id=row.id, reporter_id=row.reporter_id)
            for row in rows
        ]

    async def dismiss_pending_listing_report(self, report_id: UUID) -> UUID | None:
        """Dismiss a pending listing report; return reporter_id or None."""
        return await self._session.scalar(
            _DISMISS_PENDING_LISTING_REPORT, {"report_id": report_id}
        )

    async def pending_request_application_id(self, report_id: UUID) -> UUID | None:
        return await self._session.scalar(
            _PENDING_REQUEST_APPLICATION_ID, {"report_id": report_id}
        )

    async def pending_message_application_id(self, report_id: UUID) -> UUID | None:
        return await self._session.scalar(
            _PENDING_MESSAGE_APPLICATION_ID, {"report_id": report_id}
        )

    async def resolve_active_application_reports(
        self, application_id: UUID
    ) -> list[ReportResolved]:
        rows = await self._session.execute(
            _RESOLVE_ACTIVE_APPLICATION_REPORTS, {"application_id": application_id}
        )
        return [
            ReportResolved(report_id=row.id, reporter_id=row.reporter_id)
            for row in rows
        ]

    async def resolve_active_reports_against_user(
        self, user_id: UUID
    ) -> list[ReportResolved]:
        """Resolve all active reports targeting user_id across all report types."""
        rows = await self._session.execute(
            _RESOLVE_ACTIVE_REPORTS_AGAINST_USER, {"user_id": user_id}
        )
        return [
            ReportResolved(report_id=row.id, reporter_id=row.reporter_id)
            for row in rows
        ]

    async def dismiss_pending_request_report(self, report_id: UUID) -> UUID | None:
        """Dismiss a pending request report; return reporter_id or None."""
        return await self._session.scalar(
            _DISMISS_PENDING_REQUEST_REPORT, {"report_id": report_id}
        )

    async def dismiss_pending_message_report(self, report_id: UUID) -> UUID | None:
        """Dismiss a pending message report; return reporter_id or None."""
        return await self._session.scalar(
            _DISMISS_PENDING_MESSAGE_REPORT, {"report_id": report_id}
        )

    async def pending_listing_reports(self) -> list[dict[str, Any]]:
        rows = await self._session.execute(_PENDING_LISTING_REPORTS)
        return [
            {
                "id": row.id,
                "reason": row.reason,
                "created_at": row.created_at,
                "reporter": {
                    "id": row.reporter_id,
                    "display_name": row.reporter_name,
                    "username": row.reporter_username,
                },
                "animal_id": row.animal_id,
                "animal_name": row.animal_name,
            }
            for row in rows
        ]

    async def pending_listing_report(self, report_id: UUID) -> dict[str, Any] | None:
        row = (
            await self._session.execute(
                _PENDING_LISTING_REPORT, {"report_id": report_id}
            )
        ).first()
        if row is None:
            return None
        return {
            "id": row.id,
            "reason": row.reason,
            "created_at": row.created_at,
            "reporter": {
                "id": row.reporter_id,
                "display_name": row.reporter_name,
                "username": row.reporter_username,
            },
            "reported_user": _reported_user_dict(row),
            "animal_id": row.animal_id,
            "animal_name": row.animal_name,
            "special_care_notes": row.special_care_notes,
            "other_details": row.other_details,
            "photo_urls": row.photo_urls,
        }

    async def pending_request_reports(self) -> list[dict[str, Any]]:
        rows = await self._session.execute(_PENDING_REQUEST_REPORTS)
        return [
            {
                "id": row.id,
                "reason": row.reason,
                "created_at": row.created_at,
                "reporter": {
                    "id": row.reporter_id,
                    "display_name": row.reporter_name,
                    "username": row.reporter_username,
                },
                "reported_user": _reported_user_dict(row),
                "applicant_note": row.applicant_note,
                "owner_note": row.owner_note,
                "animal_name": row.animal_name,
                "application_status": row.application_status,
            }
            for row in rows
        ]

    async def pending_request_report(self, report_id: UUID) -> dict[str, Any] | None:
        row = (
            await self._session.execute(
                _PENDING_REQUEST_REPORT, {"report_id": report_id}
            )
        ).first()
        if row is None:
            return None
        return {
            "id": row.id,
            "reason": row.reason,
            "created_at": row.created_at,
            "reporter": {
                "id": row.reporter_id,
                "display_name": row.reporter_name,
                "username": row.reporter_username,
            },
            "reported_user": _reported_user_dict(row),
            "applicant_note": row.applicant_note,
            "owner_note": row.owner_note,
            "animal_name": row.animal_name,
            "application_status": row.application_status,
        }

    async def pending_message_reports(self) -> list[dict[str, Any]]:
        rows = await self._session.execute(_PENDING_MESSAGE_REPORTS)
        return [
            {
                "id": row.id,
                "reason": row.reason,
                "created_at": row.created_at,
                "reporter": {
                    "id": row.reporter_id,
                    "display_name": row.reporter_name,
                    "username": row.reporter_username,
                },
                "animal_name": row.animal_name,
            }
            for row in rows
        ]

    async def pending_message_report(self, report_id: UUID) -> dict[str, Any] | None:
        row = (
            await self._session.execute(
                _PENDING_MESSAGE_REPORT, {"report_id": report_id}
            )
        ).first()
        if row is None:
            return None
        messages = await MessageRepository(self._session).list_for(
            row.application_id, after=None
        )
        return {
            "id": row.id,
            "reason": row.reason,
            "created_at": row.created_at,
            "reporter": {
                "id": row.reporter_id,
                "display_name": row.reporter_name,
                "username": row.reporter_username,
            },
            "reported_user": _reported_user_dict(row),
            "animal_name": row.animal_name,
            "messages": messages,
        }

    async def pending_message_file(
        self, report_id: UUID, message_id: UUID
    ) -> MessageView | None:
        row = (
            await self._session.execute(
                _PENDING_MESSAGE_FILE,
                {"report_id": report_id, "message_id": message_id},
            )
        ).first()
        if row is None:
            return None
        return MessageView(
            id=row.id,
            application_id=row.application_id,
            sender_id=row.sender_id,
            sender_name=row.sender_name,
            sender_username=row.sender_username,
            kind=MessageKind(row.kind),
            body=row.body,
            sent_at=row.sent_at,
            file_name=row.file_name,
            file_size=row.file_size,
            content_type=row.content_type,
            file_key=row.file_key,
        )

    async def user_report_counts(self, user_id: UUID) -> UserReportCounts | None:
        """Count reports filed against user_id across listings, requests, and chats."""
        row = (
            await self._session.execute(_USER_REPORT_COUNTS, {"user_id": user_id})
        ).first()
        if row is None:
            return None
        return UserReportCounts(
            total=row.total,
            pending=row.pending,
            resolved=row.resolved,
            dismissed=row.dismissed,
        )
