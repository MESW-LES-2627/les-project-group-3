from dataclasses import dataclass
from datetime import datetime
from uuid import UUID

from patas_backend.models.adoption.handover_item import HandoverItem
from patas_backend.models.adoption.status import ApplicationStatus


@dataclass(frozen=True)
class SentRequest:
    """One row of the applicant's list of requests, with the animal's name and photo.

    A read model: it answers what the list shows and holds no rules. Changes go
    through AdoptionApplication, never through this.
    """

    id: UUID
    animal_id: UUID
    animal_name: str
    animal_photo_url: str | None
    status: ApplicationStatus
    applicant_note: str
    owner_note: str | None
    created_at: datetime
    owner_confirmed_at: datetime | None = None
    applicant_confirmed_at: datetime | None = None
    handover_checked: frozenset[HandoverItem] = frozenset()
    accepted_at: datetime | None = None
    is_removed_by_admin: bool = False
    admin_removal_reason: str | None = None
