from typing import Any
from uuid import UUID

from sqlalchemy import Row, text
from sqlalchemy.ext.asyncio import AsyncSession

from patas_backend.models.report.report import Report, ReportStatus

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
_ANIMAL_EXISTS = text("SELECT EXISTS (SELECT 1 FROM patas.animals WHERE id = :id)")
_APPLICATION = text(
    """
    SELECT owner_id, applicant_id, accepted_at
    FROM patas.adoption_applications
    WHERE id = :id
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
                    _ANIMAL_EXISTS, {"id": report.reported_animal_id}
                )
            )

        application_id = (
            report.reported_request_id or report.reported_conversation_id
        )
        row = (
            await self._session.execute(_APPLICATION, {"id": application_id})
        ).first()
        if row is None or report.reporter_id not in (row.owner_id, row.applicant_id):
            return False
        return (
            report.reported_conversation_id is None or row.accepted_at is not None
        )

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
