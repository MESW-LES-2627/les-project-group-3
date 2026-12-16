from datetime import date, datetime
from typing import TYPE_CHECKING, ClassVar, NoReturn
from uuid import UUID

from patas_backend.models.adoption.errors import InvalidTransition
from patas_backend.models.adoption.events import (
    ApplicationAccepted,
    ApplicationAdopted,
    ApplicationClosed,
    ApplicationDeclined,
    ApplicationRemovedByAdmin,
    ApplicationWithdrawn,
    HandoverConfirmed,
)
from patas_backend.models.adoption.handover_item import HandoverItem
from patas_backend.models.adoption.status import ApplicationStatus
from patas_backend.models.conversation import (
    Attachment,
    LogEntry,
    Message,
    MessagePosted,
)

if TYPE_CHECKING:
    from patas_backend.models.adoption.application import AdoptionApplication

S = ApplicationStatus


class ApplicationState:
    """What an application in one status can do.

    Each status is one subclass. A subclass overrides only the changes that status
    allows; every other change is refused here. The states hold no data, so one
    instance of each is shared (see STATES).
    """

    status: ClassVar[ApplicationStatus]
    # US-22, rule (b): may the two sides open the files of the conversation?
    # Closed unless a state opens them: a request that ends without an adoption
    # must not leave someone's personal documents with the other side.
    files_open: ClassVar[bool] = False

    def accept(
        self, app: "AdoptionApplication", note: str | None, at: datetime
    ) -> None:
        self._refuse("accepted")

    def decline(self, app: "AdoptionApplication", note: str | None) -> None:
        self._refuse("declined")

    def withdraw(self, app: "AdoptionApplication") -> None:
        self._refuse("withdrawn")

    def confirm_handover(
        self, app: "AdoptionApplication", by_owner: bool, at: datetime
    ) -> None:
        self._refuse("handed over")

    def set_handover_item(
        self, app: "AdoptionApplication", item: HandoverItem, checked: bool
    ) -> None:
        self._refuse("changed in its handover checklist")

    def close(self, app: "AdoptionApplication", reason: str | None = None) -> None:
        self._refuse("closed")

    def remove_by_admin(self, app: "AdoptionApplication", reason: str) -> None:
        app.is_removed_by_admin = True
        app.admin_removal_reason = reason
        app._record(
            ApplicationRemovedByAdmin(
                application_id=app.id,
                animal_id=app.animal_id,
                was_accepted=False,
                reason=reason,
            )
        )

    def post_message(
        self, app: "AdoptionApplication", sender_id: UUID, body: str, at: datetime
    ) -> Message:
        self._refuse("written to")

    def share_file(
        self,
        app: "AdoptionApplication",
        sender_id: UUID,
        attachment: Attachment,
        at: datetime,
    ) -> Message:
        self._refuse("sent a file")

    def write_log(
        self,
        app: "AdoptionApplication",
        author_id: UUID,
        entry_date: date,
        body: str,
        at: datetime,
    ) -> LogEntry:
        self._refuse("have its log changed")

    def revise_log(
        self,
        app: "AdoptionApplication",
        entry: LogEntry,
        entry_date: date,
        body: str,
        at: datetime,
    ) -> LogEntry:
        self._refuse("have its log changed")

    def erase_log(self, app: "AdoptionApplication", entry: LogEntry) -> None:
        self._refuse("have its log changed")

    def _refuse(self, action: str) -> NoReturn:
        raise InvalidTransition(
            f"an application that is {self.status.value} cannot be {action}"
        )


class _ActiveState(ApplicationState):
    """Open and Accepted: both can still be declined or withdrawn."""

    def decline(self, app: "AdoptionApplication", note: str | None) -> None:
        app.owner_note = note
        app._become(
            S.DECLINED,
            ApplicationDeclined(
                application_id=app.id,
                animal_id=app.animal_id,
                was_accepted=self.status is S.ACCEPTED,
                note=note,
            ),
        )

    def withdraw(self, app: "AdoptionApplication") -> None:
        app._become(
            S.WITHDRAWN,
            ApplicationWithdrawn(
                application_id=app.id,
                animal_id=app.animal_id,
                was_accepted=self.status is S.ACCEPTED,
            ),
        )

    def close(self, app: "AdoptionApplication", reason: str | None = None) -> None:
        app._become(
            S.CLOSED,
            ApplicationClosed(
                application_id=app.id,
                animal_id=app.animal_id,
                was_accepted=self.status is S.ACCEPTED,
                reason=reason,
            ),
        )

    def remove_by_admin(self, app: "AdoptionApplication", reason: str) -> None:
        app.is_removed_by_admin = True
        app.admin_removal_reason = reason
        app._become(
            S.CLOSED,
            ApplicationRemovedByAdmin(
                application_id=app.id,
                animal_id=app.animal_id,
                was_accepted=self.status is S.ACCEPTED,
                reason=reason,
            ),
        )


class OpenState(_ActiveState):
    status = S.OPEN

    def accept(
        self, app: "AdoptionApplication", note: str | None, at: datetime
    ) -> None:
        app.owner_note = note
        app.accepted_at = at
        app._become(
            S.ACCEPTED,
            ApplicationAccepted(
                application_id=app.id,
                animal_id=app.animal_id,
                note=note,
            ),
        )


class AcceptedState(_ActiveState):
    status = S.ACCEPTED
    files_open = True

    def set_handover_item(
        self, app: "AdoptionApplication", item: HandoverItem, checked: bool
    ) -> None:
        app.handover_checked = (
            app.handover_checked | {item} if checked else app.handover_checked - {item}
        )

    def post_message(
        self, app: "AdoptionApplication", sender_id: UUID, body: str, at: datetime
    ) -> Message:
        message = Message.write(
            application_id=app.id, sender_id=sender_id, body=body, at=at
        )
        app._record(
            MessagePosted(
                application_id=app.id, message_id=message.id, sender_id=sender_id
            )
        )
        return message

    def share_file(
        self,
        app: "AdoptionApplication",
        sender_id: UUID,
        attachment: Attachment,
        at: datetime,
    ) -> Message:
        message = Message.share(
            application_id=app.id, sender_id=sender_id, attachment=attachment, at=at
        )
        app._record(
            MessagePosted(
                application_id=app.id, message_id=message.id, sender_id=sender_id
            )
        )
        return message

    def write_log(
        self,
        app: "AdoptionApplication",
        author_id: UUID,
        entry_date: date,
        body: str,
        at: datetime,
    ) -> LogEntry:
        return LogEntry.write(
            application_id=app.id,
            author_id=author_id,
            entry_date=entry_date,
            body=body,
            at=at,
        )

    def revise_log(
        self,
        app: "AdoptionApplication",
        entry: LogEntry,
        entry_date: date,
        body: str,
        at: datetime,
    ) -> LogEntry:
        return entry.revised(entry_date=entry_date, body=body, at=at)

    def erase_log(self, app: "AdoptionApplication", entry: LogEntry) -> None:
        """Only decides: the entry is removed by the repository."""

    def confirm_handover(
        self, app: "AdoptionApplication", by_owner: bool, at: datetime
    ) -> None:
        if by_owner:
            if app.owner_confirmed_at is not None:
                raise InvalidTransition("the owner already confirmed the handover")
            app.owner_confirmed_at = at
        else:
            if app.applicant_confirmed_at is not None:
                raise InvalidTransition("the applicant already confirmed the handover")
            app.applicant_confirmed_at = at
        if (
            app.owner_confirmed_at is not None
            and app.applicant_confirmed_at is not None
        ):
            app._become(
                S.ADOPTED,
                ApplicationAdopted(
                    application_id=app.id,
                    animal_id=app.animal_id,
                    confirmed_by=app.owner_id if by_owner else app.applicant_id,
                ),
            )
        else:
            # US-41: only the first confirmation; the second one adopts instead.
            app._record(
                HandoverConfirmed(
                    application_id=app.id,
                    animal_id=app.animal_id,
                    confirmed_by=app.owner_id if by_owner else app.applicant_id,
                )
            )


# The four final states allow nothing: every change is refused by the base class.
class DeclinedState(ApplicationState):
    status = S.DECLINED


class WithdrawnState(ApplicationState):
    status = S.WITHDRAWN


class ClosedState(ApplicationState):
    status = S.CLOSED


class AdoptedState(ApplicationState):
    status = S.ADOPTED
    # The new owner keeps the vaccination record and the rest of what was sent.
    files_open = True

    def remove_by_admin(self, app: "AdoptionApplication", reason: str) -> None:
        self._refuse("removed by an administrator")


STATES: dict[ApplicationStatus, ApplicationState] = {
    state.status: state
    for state in (
        OpenState(),
        AcceptedState(),
        DeclinedState(),
        WithdrawnState(),
        ClosedState(),
        AdoptedState(),
    )
}
