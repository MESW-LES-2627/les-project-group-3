from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Request, status
from pydantic import BaseModel, ConfigDict, Field, model_validator

from patas_backend.auth.dependencies import get_current_user
from patas_backend.config import Settings
from patas_backend.models.user import InvalidUser, User, UsernameTaken
from patas_backend.services.rate_limit import limit_username_check
from patas_backend.services.storage import (
    MAX_PHOTO_BYTES,
    InvalidUploadUrl,
    PhotoStorage,
    UnsupportedImageType,
    UploadsNotConfigured,
)
from patas_backend.services.users import UNSET, UserService

router = APIRouter()


class ProfilePhotoPresignedUrlRequest(BaseModel):
    content_type: str = "image/jpeg"
    # Signed into the URL, so storage refuses a file of any other size.
    size: int = Field(gt=0, le=MAX_PHOTO_BYTES)


class ProfilePhotoPresignedUrlResponse(BaseModel):
    upload_url: str
    public_url: str


class UpdateUserRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    name: str | None = None
    username: str | None = None
    bio: str | None = None
    photo_url: str | None = None

    @model_validator(mode="after")
    def _changes_something(self) -> "UpdateUserRequest":
        if not self.model_fields_set:
            raise ValueError("give at least one field to update")
        if "name" in self.model_fields_set and self.name is None:
            raise ValueError("name must not be null")
        if "username" in self.model_fields_set and self.username is None:
            raise ValueError("username must not be null")
        return self


class UserResponse(BaseModel):
    id: UUID
    name: str
    email: str
    username: str
    is_platform_admin: bool
    photo_url: str | None
    bio: str | None

    @classmethod
    def from_domain(cls, user: User) -> "UserResponse":
        return cls(
            id=user.id,
            name=user.name,
            email=user.email,
            username=user.username,
            is_platform_admin=user.is_platform_admin,
            photo_url=user.photo_url,
            bio=user.bio,
        )


class UsernameAvailabilityResponse(BaseModel):
    username: str
    available: bool


def get_user_service(request: Request) -> UserService:
    return UserService(request.app.state.session_factory)


def get_settings(request: Request) -> Settings:
    settings: Settings = request.app.state.settings
    return settings


@router.post("/me/photo/presigned-url", response_model=ProfilePhotoPresignedUrlResponse)
async def create_profile_photo_presigned_url(
    body: ProfilePhotoPresignedUrlRequest,
    user: Annotated[User, Depends(get_current_user)],
    settings: Annotated[Settings, Depends(get_settings)],
) -> ProfilePhotoPresignedUrlResponse:
    """A short-lived URL the browser uses to upload a profile photo straight to R2."""
    storage = PhotoStorage(settings)
    try:
        signed = storage.presign_upload(
            scope="users",
            owner_id=user.id,
            content_type=body.content_type,
            size=body.size,
        )
    except UploadsNotConfigured as error:
        raise HTTPException(status.HTTP_503_SERVICE_UNAVAILABLE, str(error)) from error
    except UnsupportedImageType as error:
        raise HTTPException(
            status.HTTP_422_UNPROCESSABLE_CONTENT, str(error)
        ) from error

    return ProfilePhotoPresignedUrlResponse(
        upload_url=signed.upload_url,
        public_url=signed.public_url,
    )


@router.get("/me", response_model=UserResponse)
async def me(user: Annotated[User, Depends(get_current_user)]) -> UserResponse:
    return UserResponse.from_domain(user)


@router.patch("/me", response_model=UserResponse)
async def update_me(
    body: UpdateUserRequest,
    user: Annotated[User, Depends(get_current_user)],
    service: Annotated[UserService, Depends(get_user_service)],
    settings: Annotated[Settings, Depends(get_settings)],
) -> UserResponse:
    photo_url_arg = UNSET
    if "photo_url" in body.model_fields_set:
        cleaned_photo = body.photo_url.strip() if body.photo_url is not None else ""
        if cleaned_photo:
            try:
                PhotoStorage(settings).ensure_own_url(
                    cleaned_photo,
                    scope="users",
                    owner_id=user.id,
                    require_image_extension=True,
                )
            except InvalidUploadUrl as error:
                raise HTTPException(
                    status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                    detail=str(error),
                ) from error
            photo_url_arg = cleaned_photo
        else:
            photo_url_arg = None

    bio_arg = body.bio if "bio" in body.model_fields_set else UNSET

    try:
        updated = await service.update_profile(
            user,
            name=body.name,
            username=body.username,
            bio=bio_arg,
            photo_url=photo_url_arg,
        )
    except InvalidUser as error:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT, detail=str(error)
        ) from error
    except UsernameTaken as error:
        raise HTTPException(
            status.HTTP_409_CONFLICT,
            {"code": "username_taken", "message": "That username is already taken"},
        ) from error
    return UserResponse.from_domain(updated)


# Public: the register page asks before the account exists. It says no more than
# trying to sign up with the username would (ADR 0024, decision 5).
@router.get(
    "/usernames/{username}",
    response_model=UsernameAvailabilityResponse,
    dependencies=[Depends(limit_username_check)],
)
async def username_availability(
    username: str, service: Annotated[UserService, Depends(get_user_service)]
) -> UsernameAvailabilityResponse:
    try:
        available = await service.is_username_available(username)
    except InvalidUser as error:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT, detail=str(error)
        ) from error
    return UsernameAvailabilityResponse(username=username.strip(), available=available)
