from datetime import UTC, datetime
from uuid import UUID, uuid4

import pytest
from fastapi import HTTPException
from sqlalchemy.exc import IntegrityError

from patas_backend.models.animal import (
    Animal,
    AnimalRepository,
    InvalidAnimal,
    Species,
)
from patas_backend.models.conversation import MessageView
from patas_backend.models.conversation.attachment import MessageKind
from patas_backend.models.report import Report
from patas_backend.models.report.repository import ReportRepository
from patas_backend.routers.reports import (
    ListingRemovalResponse,
    RemoveListingBody,
    open_admin_report_message_file,
    remove_reported_listing,
)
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


class _RemovalService:
    def __init__(
        self,
        result: Animal | None = None,
        error: InvalidAnimal | None = None,
    ) -> None:
        self._result = result
        self._error = error

    async def remove_reported_listing(
        self, report_id: UUID, reason: str
    ) -> Animal | None:
        if self._error is not None:
            raise self._error
        return self._result


def test_listing_removal_response_rejects_an_animal_without_removal_details() -> None:
    animal = Animal.publish(
        owner_id=uuid4(),
        name="Rex",
        species=Species.DOG,
    )

    with pytest.raises(ValueError, match="removed listing"):
        ListingRemovalResponse.from_animal(animal)


async def test_remove_reported_listing_maps_invalid_reason_to_422() -> None:
    with pytest.raises(HTTPException) as raised:
        await remove_reported_listing(
            uuid4(),
            RemoveListingBody(reason=""),
            _RemovalService(
                error=InvalidAnimal("the removal reason must not be blank")
            ),  # type: ignore[arg-type]
        )

    assert raised.value.status_code == 422
    assert raised.value.detail == "the removal reason must not be blank"


async def test_remove_reported_listing_maps_missing_report_to_404() -> None:
    with pytest.raises(HTTPException) as raised:
        await remove_reported_listing(
            uuid4(),
            RemoveListingBody(reason="Policy violation"),
            _RemovalService(),  # type: ignore[arg-type]
        )

    assert raised.value.status_code == 404


async def test_submit_returns_none_for_a_missing_report_target() -> None:
    error = _integrity_error("reports_reported_animal_id_fkey")
    service = ReportService(
        _SessionFactory(error),
        EventDispatcher(),  # type: ignore[arg-type]
    )

    assert await service.submit(_report()) is None


async def test_removal_returns_none_when_no_pending_report_exists(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    async def no_pending_report(_: ReportRepository, report_id: UUID) -> UUID | None:
        return None

    monkeypatch.setattr(
        ReportRepository, "pending_listing_animal_id", no_pending_report
    )
    service = ReportService(_SuccessfulSessionFactory(), EventDispatcher())  # type: ignore[arg-type]

    assert await service.remove_reported_listing(uuid4(), "Policy violation") is None


@pytest.mark.parametrize(
    ("scenario", "expected_lookups"),
    [("missing_animal", 1), ("already_removed", 1), ("resolved_report", 2)],
)
async def test_removal_returns_none_if_listing_or_report_changed(
    scenario: str,
    expected_lookups: int,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    animal = Animal.publish(
        owner_id=uuid4(),
        name="Rex",
        species=Species.DOG,
    )
    if scenario == "already_removed":
        animal.remove_by_admin("Earlier policy violation")

    lookup_count = 0

    async def pending_report(_: ReportRepository, report_id: UUID) -> UUID | None:
        nonlocal lookup_count
        lookup_count += 1
        if scenario == "resolved_report" and lookup_count == 2:
            return None
        return animal.id

    async def get_animal(
        _: AnimalRepository, requested_animal_id: UUID
    ) -> Animal | None:
        if scenario == "missing_animal":
            return None
        return animal

    monkeypatch.setattr(ReportRepository, "pending_listing_animal_id", pending_report)
    monkeypatch.setattr(AnimalRepository, "get_for_update", get_animal)
    service = ReportService(_SuccessfulSessionFactory(), EventDispatcher())  # type: ignore[arg-type]

    assert await service.remove_reported_listing(uuid4(), "Policy violation") is None
    assert lookup_count == expected_lookups
    assert animal.is_removed_by_admin is (scenario == "already_removed")
    if scenario == "already_removed":
        assert animal.admin_removal_reason == "Earlier policy violation"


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
