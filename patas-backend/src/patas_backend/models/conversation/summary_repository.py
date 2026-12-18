from typing import Any
from uuid import UUID

from sqlalchemy import Row, text
from sqlalchemy.ext.asyncio import AsyncSession

from patas_backend.models.adoption.status import ApplicationStatus
from patas_backend.models.animal.animal import cover_photo
from patas_backend.models.conversation.attachment import MessageKind
from patas_backend.models.conversation.conversation_summary import (
    ConversationRole,
    ConversationSummary,
    LastMessage,
)

# Both sides in one query: the other person is the applicant when I own the animal,
# else the owner. LATERAL picks one newest message per request (id breaks a tie, as
# in the chat). A request never accepted has no conversation and stays out.
_SELECT_FOR_USER = text(
    """
    SELECT a.id AS application_id, a.status, a.accepted_at,
           an.name AS animal_name, an.photo_urls AS animal_photo_urls,
           CASE WHEN a.owner_id = :user_id THEN 'owner' ELSE 'applicant' END
               AS my_role,
           o.name AS other_name, o.username AS other_username,
           o.photo_url AS other_photo_url,
           last.kind AS last_kind, last.body AS last_body,
           last.sent_at AS last_sent_at
    FROM patas.adoption_applications a
    JOIN patas.animals an ON an.id = a.animal_id
    JOIN patas.users o ON o.id = CASE WHEN a.owner_id = :user_id
                                      THEN a.applicant_id ELSE a.owner_id END
    LEFT JOIN LATERAL (
        SELECT m.kind, m.body, m.sent_at
        FROM patas.messages m
        WHERE m.application_id = a.id
        ORDER BY m.sent_at DESC, m.id DESC
        LIMIT 1
    ) last ON true
    WHERE (a.owner_id = :user_id OR a.applicant_id = :user_id)
      AND a.accepted_at IS NOT NULL
    ORDER BY COALESCE(last.sent_at, a.accepted_at) DESC, a.id
    """
)


def _last_message(row: Row[Any]) -> LastMessage | None:
    if row.last_kind is None:
        return None
    return LastMessage(
        kind=MessageKind(row.last_kind), body=row.last_body, sent_at=row.last_sent_at
    )


class ConversationSummaryRepository:
    """Reads the Messages page's rows (US-43). It never writes."""

    def __init__(self, session: AsyncSession) -> None:
        self._session = session

    async def list_for(self, user_id: UUID) -> list[ConversationSummary]:
        """The caller's conversations, both roles, most recent activity first."""
        result = await self._session.execute(_SELECT_FOR_USER, {"user_id": user_id})
        return [
            ConversationSummary(
                application_id=row.application_id,
                animal_name=row.animal_name,
                animal_photo_url=cover_photo(row.animal_photo_urls),
                status=ApplicationStatus(row.status),
                my_role=ConversationRole(row.my_role),
                other_name=row.other_name,
                other_username=row.other_username,
                other_photo_url=row.other_photo_url,
                accepted_at=row.accepted_at,
                last_message=_last_message(row),
            )
            for row in result
        ]
