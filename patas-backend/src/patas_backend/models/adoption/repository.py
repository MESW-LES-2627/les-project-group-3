import json
from typing import Any
from uuid import UUID

from sqlalchemy import Row, text
from sqlalchemy.ext.asyncio import AsyncSession

from patas_backend.models.adoption.application import AdoptionApplication
from patas_backend.models.adoption.handover_item import HandoverItem
from patas_backend.models.adoption.profile_snapshot import ProfileSnapshot
from patas_backend.models.adoption.received_request import ReceivedRequest
from patas_backend.models.adoption.sent_request import SentRequest
from patas_backend.models.adoption.status import ApplicationStatus
from patas_backend.models.animal import cover_photo

_COLUMNS = """
    id, animal_id, owner_id, applicant_id, applicant_note, applicant_profile,
    status, owner_note, owner_confirmed_at, applicant_confirmed_at,
    handover_checked, accepted_at, is_removed_by_admin, admin_removal_reason,
    created_at
"""

_INSERT = text(
    """
    INSERT INTO patas.adoption_applications
        (id, animal_id, owner_id, applicant_id, applicant_note, applicant_profile,
         status, owner_note, owner_confirmed_at, applicant_confirmed_at,
         handover_checked, accepted_at)
    VALUES (
        :id, :animal_id, :owner_id, :applicant_id, :applicant_note,
        CAST(:applicant_profile AS jsonb),
        CAST(:status AS patas.application_status),
        :owner_note, :owner_confirmed_at, :applicant_confirmed_at,
        CAST(:handover_checked AS text[]), :accepted_at
    )
    """
)
# Only what a transition or a tick can change. The request itself (animal, owner,
# applicant, note and profile snapshot) is fixed when it is made.
_UPDATE = text(
    """
    UPDATE patas.adoption_applications
    SET
        status = CAST(:status AS patas.application_status),
        owner_note = :owner_note,
        owner_confirmed_at = :owner_confirmed_at,
        applicant_confirmed_at = :applicant_confirmed_at,
        handover_checked = CAST(:handover_checked AS text[]),
        accepted_at = :accepted_at,
        is_removed_by_admin = :is_removed_by_admin,
        admin_removal_reason = :admin_removal_reason
    WHERE id = :id
    """
)
_SELECT_BY_ID = text(
    f"SELECT {_COLUMNS} FROM patas.adoption_applications WHERE id = :id"
)
_SELECT_BY_ID_FOR_UPDATE = text(_SELECT_BY_ID.text + " FOR UPDATE")
_SELECT_ANIMAL_ID = text(
    "SELECT animal_id FROM patas.adoption_applications WHERE id = :id"
)
_SELECT_ACTIVE_FOR_APPLICANT = text(
    f"""
    SELECT {_COLUMNS}
    FROM patas.adoption_applications
    WHERE animal_id = :animal_id AND applicant_id = :applicant_id
      AND status IN ('open', 'accepted')
    """
)
# created_at ties inside one transaction (now() is fixed per transaction), so id
# keeps the order deterministic there.
_SELECT_OPEN_FOR_ANIMAL_FOR_UPDATE = text(
    f"""
    SELECT {_COLUMNS}
    FROM patas.adoption_applications
    WHERE animal_id = :animal_id AND status = 'open'
    ORDER BY created_at, id
    FOR UPDATE
    """
)
_SELECT_ACTIVE_ANIMAL_IDS_INVOLVING_USER = text(
    """
    SELECT DISTINCT animal_id
    FROM patas.adoption_applications
    WHERE status IN ('open', 'accepted')
      AND (applicant_id = :user_id OR owner_id = :user_id)
    ORDER BY animal_id
    """
)
_SELECT_ACTIVE_INVOLVING_USER_FOR_UPDATE = text(
    f"""
    SELECT {_COLUMNS}
    FROM patas.adoption_applications
    WHERE status IN ('open', 'accepted')
      AND (applicant_id = :user_id OR owner_id = :user_id)
    ORDER BY created_at, id
    FOR UPDATE
    """
)
# The applicant's list (US-17). It joins the animal for its name and photos and
# leaves out the profile snapshot, which is for the owner. The foreign key restricts
# deleting an animal with applications, so the inner join never drops a row.
# The list and the page of one request read the same columns (US-43).
_SELECT_SENT = """
    SELECT a.id, a.animal_id, an.name AS animal_name,
           an.photo_urls AS animal_photo_urls, a.status,
           a.applicant_note, a.owner_note, a.owner_confirmed_at,
           a.applicant_confirmed_at, a.handover_checked, a.accepted_at,
           a.is_removed_by_admin, a.admin_removal_reason, a.created_at
    FROM patas.adoption_applications a
    JOIN patas.animals an ON an.id = a.animal_id
"""
_SELECT_SENT_BY_APPLICANT = text(
    _SELECT_SENT
    + " WHERE a.applicant_id = :applicant_id ORDER BY a.created_at DESC, a.id"
)
_SELECT_SENT_ONE = text(
    _SELECT_SENT + " WHERE a.id = :id AND a.applicant_id = :applicant_id"
)
_SELECT_RECEIVED = """
    SELECT a.id, a.animal_id, an.name AS animal_name,
           an.photo_urls AS animal_photo_urls, a.applicant_id,
           u.name AS applicant_name, u.username AS applicant_username,
           u.photo_url AS applicant_photo_url, u.bio AS applicant_bio,
           a.status, a.applicant_note,
           a.applicant_profile, a.owner_note,
           a.owner_confirmed_at, a.applicant_confirmed_at, a.handover_checked,
           a.accepted_at, a.is_removed_by_admin, a.admin_removal_reason,
           a.created_at
    FROM patas.adoption_applications a
    JOIN patas.animals an ON an.id = a.animal_id
    JOIN patas.users u ON u.id = a.applicant_id
"""
_SELECT_RECEIVED_BY_OWNER = text(
    _SELECT_RECEIVED + " WHERE a.owner_id = :owner_id ORDER BY a.created_at DESC, a.id"
)
_SELECT_RECEIVED_ONE = text(
    _SELECT_RECEIVED + " WHERE a.id = :id AND a.owner_id = :owner_id"
)


def _to_params(application: AdoptionApplication) -> dict[str, Any]:
    return {
        "id": application.id,
        "animal_id": application.animal_id,
        "owner_id": application.owner_id,
        "applicant_id": application.applicant_id,
        "applicant_note": application.applicant_note,
        "applicant_profile": json.dumps(application.applicant_profile.to_json()),
        "status": application.status.value,
        "owner_note": application.owner_note,
        "owner_confirmed_at": application.owner_confirmed_at,
        "applicant_confirmed_at": application.applicant_confirmed_at,
        # Sorted, so that the stored value does not depend on the set's order.
        "handover_checked": sorted(item.value for item in application.handover_checked),
        "accepted_at": application.accepted_at,
        "is_removed_by_admin": application.is_removed_by_admin,
        "admin_removal_reason": application.admin_removal_reason,
    }


def _checked_items(keys: list[str]) -> frozenset[HandoverItem]:
    return frozenset(HandoverItem(key) for key in keys)


def _from_row(row: Row[Any]) -> AdoptionApplication:
    return AdoptionApplication(
        id=row.id,
        animal_id=row.animal_id,
        owner_id=row.owner_id,
        applicant_id=row.applicant_id,
        applicant_note=row.applicant_note,
        # The driver hands jsonb back already parsed.
        applicant_profile=ProfileSnapshot.from_json(row.applicant_profile),
        status=ApplicationStatus(row.status),
        owner_note=row.owner_note,
        owner_confirmed_at=row.owner_confirmed_at,
        applicant_confirmed_at=row.applicant_confirmed_at,
        handover_checked=_checked_items(row.handover_checked),
        accepted_at=row.accepted_at,
        is_removed_by_admin=row.is_removed_by_admin,
        admin_removal_reason=row.admin_removal_reason,
        created_at=row.created_at,
    )


def _sent_from_row(row: Row[Any]) -> SentRequest:
    return SentRequest(
        id=row.id,
        animal_id=row.animal_id,
        animal_name=row.animal_name,
        animal_photo_url=cover_photo(row.animal_photo_urls),
        status=ApplicationStatus(row.status),
        applicant_note=row.applicant_note,
        owner_note=row.owner_note,
        owner_confirmed_at=row.owner_confirmed_at,
        applicant_confirmed_at=row.applicant_confirmed_at,
        handover_checked=_checked_items(row.handover_checked),
        accepted_at=row.accepted_at,
        is_removed_by_admin=row.is_removed_by_admin,
        admin_removal_reason=row.admin_removal_reason,
        created_at=row.created_at,
    )


def _received_from_row(row: Row[Any]) -> ReceivedRequest:
    return ReceivedRequest(
        id=row.id,
        animal_id=row.animal_id,
        animal_name=row.animal_name,
        animal_photo_url=cover_photo(row.animal_photo_urls),
        applicant_id=row.applicant_id,
        applicant_name=row.applicant_name,
        applicant_username=row.applicant_username,
        applicant_photo_url=row.applicant_photo_url,
        applicant_bio=row.applicant_bio,
        status=ApplicationStatus(row.status),
        applicant_note=row.applicant_note,
        applicant_profile=ProfileSnapshot.from_json(row.applicant_profile),
        owner_note=row.owner_note,
        owner_confirmed_at=row.owner_confirmed_at,
        applicant_confirmed_at=row.applicant_confirmed_at,
        handover_checked=_checked_items(row.handover_checked),
        accepted_at=row.accepted_at,
        is_removed_by_admin=row.is_removed_by_admin,
        admin_removal_reason=row.admin_removal_reason,
        created_at=row.created_at,
    )


class AdoptionApplicationRepository:
    """Persistence for AdoptionApplication. The caller owns the transaction.

    This never commits. Lock order across the adoption use cases is always the
    animal first, then its applications.
    """

    def __init__(self, session: AsyncSession) -> None:
        self._session = session

    async def add(self, application: AdoptionApplication) -> None:
        await self._session.execute(_INSERT, _to_params(application))

    async def update(self, application: AdoptionApplication) -> None:
        """Save a transition. Load the application with get_for_update first, so
        that two changes at once cannot overwrite each other (ADR 0014)."""
        await self._session.execute(_UPDATE, _to_params(application))

    async def get_by_id(self, application_id: UUID) -> AdoptionApplication | None:
        """A plain read, with no lock."""
        result = await self._session.execute(_SELECT_BY_ID, {"id": application_id})
        row = result.first()
        return _from_row(row) if row is not None else None

    async def get_for_update(self, application_id: UUID) -> AdoptionApplication | None:
        """Like get_by_id, but locks the row until the transaction ends."""
        result = await self._session.execute(
            _SELECT_BY_ID_FOR_UPDATE, {"id": application_id}
        )
        row = result.first()
        return _from_row(row) if row is not None else None

    async def get_active(
        self, animal_id: UUID, applicant_id: UUID
    ) -> AdoptionApplication | None:
        """The applicant's open or accepted request for this animal, if any.

        The database allows at most one such request per applicant and animal.
        """
        result = await self._session.execute(
            _SELECT_ACTIVE_FOR_APPLICANT,
            {"animal_id": animal_id, "applicant_id": applicant_id},
        )
        row = result.first()
        return _from_row(row) if row is not None else None

    async def get_animal_id(self, application_id: UUID) -> UUID | None:
        """Which animal an application is for, without locking anything.

        Use cases read this first, so they can lock the animal before the
        application.
        """
        result = await self._session.execute(_SELECT_ANIMAL_ID, {"id": application_id})
        return result.scalar_one_or_none()

    async def list_open_for_animal_for_update(
        self, animal_id: UUID
    ) -> list[AdoptionApplication]:
        """The animal's open applications, oldest first, locked until the end of
        the transaction."""
        result = await self._session.execute(
            _SELECT_OPEN_FOR_ANIMAL_FOR_UPDATE, {"animal_id": animal_id}
        )
        return [_from_row(row) for row in result]

    async def list_active_animal_ids_involving_user(self, user_id: UUID) -> list[UUID]:
        """Distinct animal ids of open or accepted applications involving user_id,
        ordered by id so callers can lock animals before applications."""
        result = await self._session.execute(
            _SELECT_ACTIVE_ANIMAL_IDS_INVOLVING_USER, {"user_id": user_id}
        )
        return list(result.scalars())

    async def list_active_involving_user_for_update(
        self, user_id: UUID
    ) -> list[AdoptionApplication]:
        """Every open or accepted application where user_id is applicant or owner,
        oldest first, locked until the end of the transaction."""
        result = await self._session.execute(
            _SELECT_ACTIVE_INVOLVING_USER_FOR_UPDATE, {"user_id": user_id}
        )
        return [_from_row(row) for row in result]

    async def list_sent_by(self, applicant_id: UUID) -> list[SentRequest]:
        """Every request the applicant sent, in any status, newest first."""
        result = await self._session.execute(
            _SELECT_SENT_BY_APPLICANT, {"applicant_id": applicant_id}
        )
        return [_sent_from_row(row) for row in result]

    async def get_sent(
        self, application_id: UUID, applicant_id: UUID
    ) -> SentRequest | None:
        """The request if the applicant sent it; None otherwise."""
        result = await self._session.execute(
            _SELECT_SENT_ONE, {"id": application_id, "applicant_id": applicant_id}
        )
        row = result.first()
        return None if row is None else _sent_from_row(row)

    async def list_received_by(self, owner_id: UUID) -> list[ReceivedRequest]:
        """Every request for one of the owner's animals, in any status."""
        result = await self._session.execute(
            _SELECT_RECEIVED_BY_OWNER, {"owner_id": owner_id}
        )
        return [_received_from_row(row) for row in result]

    async def get_received(
        self, application_id: UUID, owner_id: UUID
    ) -> ReceivedRequest | None:
        """The request if it is for one of the owner's animals; None otherwise."""
        result = await self._session.execute(
            _SELECT_RECEIVED_ONE, {"id": application_id, "owner_id": owner_id}
        )
        row = result.first()
        return None if row is None else _received_from_row(row)
