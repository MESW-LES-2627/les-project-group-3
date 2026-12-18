from datetime import datetime
from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Request, status
from pydantic import BaseModel

from patas_backend.auth.dependencies import get_current_user
from patas_backend.models.notification import (
    NotificationKind,
    NotificationView,
)
from patas_backend.models.notification.notification_view import ReportTarget
from patas_backend.models.user import User
from patas_backend.services.notifications import NotificationService

router = APIRouter()


class NotificationResponse(BaseModel):
    id: UUID
    kind: NotificationKind
    application_id: UUID | None
    animal_id: UUID | None = None
    report_id: UUID | None = None
    report_target: ReportTarget | None = None
    animal_name: str | None
    # The other side of the request from the caller; None for moderation notices.
    other_name: str | None
    other_username: str | None
    created_at: datetime
    read_at: datetime | None

    @classmethod
    def from_view(cls, view: NotificationView) -> "NotificationResponse":
        return cls(
            id=view.id,
            kind=view.kind,
            application_id=view.application_id,
            animal_id=view.animal_id,
            report_id=view.report_id,
            report_target=view.report_target,
            animal_name=view.animal_name,
            other_name=view.other_name,
            other_username=view.other_username,
            created_at=view.created_at,
            read_at=view.read_at,
        )


class NotificationInboxResponse(BaseModel):
    unread_count: int
    notifications: list[NotificationResponse]


def get_notification_service(request: Request) -> NotificationService:
    return NotificationService(request.app.state.session_factory)


@router.get("/me/notifications", response_model=NotificationInboxResponse)
async def list_my_notifications(
    user: Annotated[User, Depends(get_current_user)],
    service: Annotated[NotificationService, Depends(get_notification_service)],
) -> NotificationInboxResponse:
    """The caller's notifications newest first, unread ones picked first when there
    are more, and how many are unread. Never anyone else's."""
    inbox = await service.list_mine(user)
    return NotificationInboxResponse(
        unread_count=inbox.unread_count,
        notifications=[
            NotificationResponse.from_view(view) for view in inbox.notifications
        ],
    )


@router.post(
    "/me/notifications/{notification_id}/read", response_model=NotificationResponse
)
async def open_notification(
    notification_id: UUID,
    user: Annotated[User, Depends(get_current_user)],
    service: Annotated[NotificationService, Depends(get_notification_service)],
) -> NotificationResponse:
    """Marks one of the caller's notifications read; again keeps the first time. It
    returns the notification, so the page knows where it leads."""
    view = await service.open(user, notification_id)
    if view is None:
        # Also for another person's notification: to the caller it does not exist.
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Notification not found")
    return NotificationResponse.from_view(view)


class UnreadCountResponse(BaseModel):
    unread_count: int


@router.post("/me/notifications/read", response_model=UnreadCountResponse)
async def read_all_my_notifications(
    user: Annotated[User, Depends(get_current_user)],
    service: Annotated[NotificationService, Depends(get_notification_service)],
) -> UnreadCountResponse:
    """Marks all of the caller's notifications read, also those not in the list."""
    return UnreadCountResponse(unread_count=await service.read_all(user))


@router.delete(
    "/me/notifications/{notification_id}", status_code=status.HTTP_204_NO_CONTENT
)
async def delete_notification(
    notification_id: UUID,
    user: Annotated[User, Depends(get_current_user)],
    service: Annotated[NotificationService, Depends(get_notification_service)],
) -> None:
    """Deletes one of the caller's notifications for good."""
    if not await service.delete(user, notification_id):
        # Also for another person's notification: to the caller it does not exist.
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Notification not found")


@router.post(
    "/applications/{application_id}/notifications/read",
    response_model=UnreadCountResponse,
)
async def read_conversation_notification(
    application_id: UUID,
    user: Annotated[User, Depends(get_current_user)],
    service: Annotated[NotificationService, Depends(get_notification_service)],
) -> UnreadCountResponse:
    """Entering a conversation reads its "new message" notification (US-42)."""
    return UnreadCountResponse(
        unread_count=await service.read_conversation(user, application_id)
    )
