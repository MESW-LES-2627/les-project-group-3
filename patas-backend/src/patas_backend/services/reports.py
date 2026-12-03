from uuid import UUID

from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from patas_backend.models.report import (
    ActiveReportExists,
    Report,
    ReportRepository,
)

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

    def __init__(self, session_factory: async_sessionmaker[AsyncSession]) -> None:
        self._session_factory = session_factory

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
