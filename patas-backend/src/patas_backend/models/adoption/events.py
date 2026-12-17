from dataclasses import dataclass
from uuid import UUID

from patas_backend.models.events import DomainEvent


@dataclass(frozen=True)
class ApplicationEvent(DomainEvent):
    application_id: UUID
    animal_id: UUID


# A new request, for the owner to answer.
@dataclass(frozen=True)
class ApplicationSubmitted(ApplicationEvent):
    note: str | None = None


@dataclass(frozen=True)
class ApplicationAccepted(ApplicationEvent):
    note: str | None = None


@dataclass(frozen=True)
class ApplicationDeclined(ApplicationEvent):
    # An accepted application had reserved the animal, so declining it frees it.
    was_accepted: bool
    note: str | None = None


@dataclass(frozen=True)
class ApplicationWithdrawn(ApplicationEvent):
    was_accepted: bool


@dataclass(frozen=True)
class HandoverConfirmed(ApplicationEvent):
    # US-41: the first side to confirm, so the other side can be told. The second
    # confirmation adopts instead (ApplicationAdopted).
    confirmed_by: UUID


@dataclass(frozen=True)
class ApplicationAdopted(ApplicationEvent):
    confirmed_by: UUID | None = None


@dataclass(frozen=True)
class ApplicationClosed(ApplicationEvent):
    # An accepted application had reserved the animal, so closing it frees it.
    was_accepted: bool = False
    reason: str | None = None


@dataclass(frozen=True)
class ApplicationRemovedByAdmin(ApplicationEvent):
    # An accepted application had reserved the animal, so removing it frees it.
    was_accepted: bool
    reason: str | None = None
    # US-44: participants who reported this request/conversation already receive
    # report_resolved and should not also receive request_removed.
    exclude_recipient_ids: frozenset[UUID] = frozenset()
