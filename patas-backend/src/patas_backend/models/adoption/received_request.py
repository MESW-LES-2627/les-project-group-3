from dataclasses import dataclass
from datetime import datetime
from uuid import UUID

from patas_backend.models.adoption.handover_item import HandoverItem
from patas_backend.models.adoption.profile_snapshot import ProfileSnapshot
from patas_backend.models.adoption.status import ApplicationStatus


@dataclass(frozen=True)
class ReceivedRequest:
    """One request received by the animal's owner, with the saved Matchmaker
    profile, the animal's name and photo, and the applicant's current profile."""

    id: UUID
    animal_id: UUID
    animal_name: str
    animal_photo_url: str | None
    applicant_id: UUID
    applicant_name: str
    applicant_username: str
    status: ApplicationStatus
    applicant_note: str
    applicant_profile: ProfileSnapshot
    owner_note: str | None
    created_at: datetime
    applicant_photo_url: str | None = None
    applicant_bio: str | None = None
    owner_confirmed_at: datetime | None = None
    applicant_confirmed_at: datetime | None = None
    handover_checked: frozenset[HandoverItem] = frozenset()
    accepted_at: datetime | None = None
    is_removed_by_admin: bool = False
    admin_removal_reason: str | None = None
    compatibility_concerns: tuple[str, ...] = ()
