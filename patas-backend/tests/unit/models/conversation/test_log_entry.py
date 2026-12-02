from datetime import UTC, date, datetime, timedelta
from uuid import uuid4

import pytest

from patas_backend.models.conversation import (
    MAX_LOG_ENTRY_LENGTH,
    InvalidLogEntry,
    LogEntry,
)

APPLICATION, AUTHOR = uuid4(), uuid4()
NOW = datetime(2026, 12, 1, 10, 0, tzinfo=UTC)
LATER = NOW + timedelta(hours=2)


def _entry(body: str = "Vet visit", entry_date: date = date(2026, 12, 5)) -> LogEntry:
    return LogEntry.write(
        application_id=APPLICATION,
        author_id=AUTHOR,
        entry_date=entry_date,
        body=body,
        at=NOW,
    )


def test_write_trims_and_keeps_date() -> None:
    entry = _entry("  Vet visit \n", date(2027, 1, 3))

    assert entry.body == "Vet visit"
    assert entry.entry_date == date(2027, 1, 3)
    assert entry.application_id == APPLICATION
    assert entry.author_id == AUTHOR
    assert entry.created_at == entry.updated_at == NOW


@pytest.mark.parametrize("body", ["", "   \n", "x" * (MAX_LOG_ENTRY_LENGTH + 1)])
def test_blank_or_too_long_is_refused(body: str) -> None:
    with pytest.raises(InvalidLogEntry):
        _entry(body)
    with pytest.raises(InvalidLogEntry):
        _entry().revised(entry_date=date(2026, 12, 5), body=body, at=LATER)


def test_the_longest_body_is_accepted() -> None:
    body = "x" * MAX_LOG_ENTRY_LENGTH

    assert _entry(body).body == body
    assert (
        _entry().revised(entry_date=date(2026, 12, 5), body=body, at=LATER).body == body
    )


def test_revised_keeps_id_author_created_at() -> None:
    entry = _entry()

    revised = entry.revised(entry_date=date(2026, 11, 1), body=" Changed ", at=LATER)

    assert revised.id == entry.id
    assert revised.author_id == entry.author_id
    assert revised.application_id == entry.application_id
    assert revised.created_at == NOW
    assert revised.updated_at == LATER
    assert revised.body == "Changed"
    assert revised.entry_date == date(2026, 11, 1)
