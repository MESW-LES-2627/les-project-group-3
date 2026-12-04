from uuid import uuid4

import pytest

from patas_backend.models.report import InvalidReport, Report, ReportStatus


def test_report_trims_reason_and_starts_pending() -> None:
    report = Report.file(
        reporter_id=uuid4(),
        reported_animal_id=uuid4(),
        reason="  Unsafe care  ",
    )

    assert report.reason == "Unsafe care"
    assert report.status is ReportStatus.PENDING


@pytest.mark.parametrize(
    ("reason", "targets"),
    [
        ("   ", {"reported_animal_id": uuid4()}),
        ("Inappropriate", {}),
        (
            "Inappropriate",
            {
                "reported_animal_id": uuid4(),
                "reported_request_id": uuid4(),
            },
        ),
    ],
)
def test_report_rejects_blank_reasons_and_invalid_target_counts(
    reason: str, targets: dict[str, object]
) -> None:
    with pytest.raises(InvalidReport):
        Report.file(reporter_id=uuid4(), reason=reason, **targets)
