from uuid import uuid4

import pytest
from sqlalchemy.exc import IntegrityError

from patas_backend.models.report import Report
from patas_backend.services.reports import ReportService


class _DriverError(Exception):
    def __init__(self, constraint_name: str) -> None:
        self.constraint_name = constraint_name


class _FailedTransaction:
    def __init__(self, error: IntegrityError) -> None:
        self._error = error

    async def __aenter__(self) -> None:
        raise self._error

    async def __aexit__(self, *_: object) -> bool:
        return False


class _SessionFactory:
    def __init__(self, error: IntegrityError) -> None:
        self._error = error

    def begin(self) -> _FailedTransaction:
        return _FailedTransaction(self._error)


def _integrity_error(constraint_name: str) -> IntegrityError:
    original = Exception("database constraint violation")
    original.__cause__ = _DriverError(constraint_name)
    return IntegrityError("INSERT INTO reports", {}, original)


def _report() -> Report:
    return Report.file(
        reporter_id=uuid4(),
        reason="Unsafe",
        reported_animal_id=uuid4(),
    )


async def test_submit_returns_none_for_a_missing_report_target() -> None:
    error = _integrity_error("reports_reported_animal_id_fkey")
    service = ReportService(_SessionFactory(error))  # type: ignore[arg-type]

    assert await service.submit(_report()) is None


async def test_submit_reraises_unrecognized_integrity_errors() -> None:
    error = _integrity_error("unexpected_constraint")
    service = ReportService(_SessionFactory(error))  # type: ignore[arg-type]

    with pytest.raises(IntegrityError) as raised:
        await service.submit(_report())

    assert raised.value is error
