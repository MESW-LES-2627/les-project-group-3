from datetime import UTC, datetime
from uuid import uuid4

import pytest
from fastapi import HTTPException
from sqlalchemy.exc import IntegrityError

from patas_backend.models.conversation import MessageView
from patas_backend.models.conversation.attachment import MessageKind
from patas_backend.models.report import Report
from patas_backend.models.report.repository import ReportRepository
from patas_backend.routers.reports import open_admin_report_message_file
from patas_backend.services.events import EventDispatcher
from patas_backend.services.file_store import FilesUnavailable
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


class _SuccessfulTransaction:
    async def __aenter__(self) -> object:
        return object()

    async def __aexit__(self, *_: object) -> bool:
        return False


class _SuccessfulSessionFactory:
    def begin(self) -> _SuccessfulTransaction:
        return _SuccessfulTransaction()


class _MissingFileStore:
    async def get(self, _: str) -> bytes | None:
        return None


class _UnavailableReportService:
    async def open_message_attachment(
        self, report_id: object, message_id: object
    ) -> None:
        raise FilesUnavailable("storage is unreachable")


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


def _message() -> MessageView:
    return MessageView(
        id=uuid4(),
        application_id=uuid4(),
        sender_id=uuid4(),
        sender_name="Reporter",
        sender_username="reporter",
        kind=MessageKind.DOCUMENT,
        body=None,
        sent_at=datetime.now(UTC),
        file_name="report.pdf",
        file_size=10,
        content_type="application/pdf",
        file_key="conversation/report.pdf",
    )


async def test_submit_returns_none_for_a_missing_report_target() -> None:
    error = _integrity_error("reports_reported_animal_id_fkey")
    service = ReportService(
        _SessionFactory(error),
        EventDispatcher(),  # type: ignore[arg-type]
    )

    assert await service.submit(_report()) is None


async def test_submit_reraises_unrecognized_integrity_errors() -> None:
    error = _integrity_error("unexpected_constraint")
    service = ReportService(
        _SessionFactory(error),
        EventDispatcher(),  # type: ignore[arg-type]
    )

    with pytest.raises(IntegrityError) as raised:
        await service.submit(_report())

    assert raised.value is error


async def test_open_message_attachment_requires_configured_storage(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    async def pending_message_file(
        _: ReportRepository, report_id: object, message_id: object
    ) -> MessageView:
        return _message()

    monkeypatch.setattr(ReportRepository, "pending_message_file", pending_message_file)
    service = ReportService(_SuccessfulSessionFactory(), EventDispatcher())  # type: ignore[arg-type]

    with pytest.raises(FilesUnavailable, match="not configured"):
        await service.open_message_attachment(uuid4(), uuid4())


async def test_open_message_attachment_returns_none_when_blob_is_missing(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    async def pending_message_file(
        _: ReportRepository, report_id: object, message_id: object
    ) -> MessageView:
        return _message()

    monkeypatch.setattr(ReportRepository, "pending_message_file", pending_message_file)
    service = ReportService(
        _SuccessfulSessionFactory(),
        EventDispatcher(),
        _MissingFileStore(),  # type: ignore[arg-type]
    )

    assert await service.open_message_attachment(uuid4(), uuid4()) is None


async def test_admin_attachment_endpoint_maps_storage_failure_to_503() -> None:
    with pytest.raises(HTTPException) as raised:
        await open_admin_report_message_file(
            uuid4(),
            uuid4(),
            _UnavailableReportService(),  # type: ignore[arg-type]
        )

    assert raised.value.status_code == 503
