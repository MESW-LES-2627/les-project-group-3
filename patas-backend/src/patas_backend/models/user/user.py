from dataclasses import dataclass
from uuid import UUID

from patas_backend.models.events import DomainEvent
from patas_backend.models.user.errors import (
    CannotSuspendAdmin,
    InvalidUser,
    UserAlreadySuspended,
)
from patas_backend.models.user.events import UserSuspended
from patas_backend.models.user.username import derive_username, validate_username

MAX_BIO_LENGTH = 500


def validate_name(name: str) -> str:
    cleaned = name.strip()
    if not cleaned:
        raise InvalidUser("name must not be blank")
    return cleaned


def validate_email(email: str) -> str:
    cleaned = email.strip()
    # Same rule as the database CHECK: '@' must come after at least one character.
    if cleaned.find("@") < 1:
        raise InvalidUser("email must contain '@' after at least one character")
    return cleaned


def validate_bio(bio: str | None) -> str | None:
    if bio is None:
        return None
    cleaned = bio.strip()
    if not cleaned:
        return None
    if len(cleaned) > MAX_BIO_LENGTH:
        raise InvalidUser(f"bio must be at most {MAX_BIO_LENGTH} characters")
    return cleaned


def validate_photo_url(photo_url: str | None) -> str | None:
    if photo_url is None:
        return None
    cleaned = photo_url.strip()
    return cleaned or None


@dataclass
class User:
    id: UUID
    name: str
    email: str
    username: str
    is_platform_admin: bool = False
    is_suspended: bool = False
    photo_url: str | None = None
    bio: str | None = None

    def __post_init__(self) -> None:
        # Invariants hold however a User is built (provisioning or loaded from the DB).
        self.name = validate_name(self.name)
        self.email = validate_email(self.email)
        self.username = validate_username(self.username)
        self.photo_url = validate_photo_url(self.photo_url)
        self.bio = validate_bio(self.bio)
        # Not a dataclass field: it is not part of the user's data, so asdict()
        # and replace() never see it.
        self._events: list[DomainEvent] = []

    @classmethod
    def provision(cls, *, id: UUID, name: str, email: str) -> "User":
        """Create a user on first login. Admin rights are never granted here.

        The username is derived from the name until the user chooses one.
        """
        return cls(id=id, name=name, email=email, username=derive_username(name))

    def grant_platform_admin(self) -> None:
        """Make the user a platform admin. Only an operator does this."""
        self.is_platform_admin = True

    def revoke_platform_admin(self) -> None:
        """Make the user a regular user again. Only an operator does this."""
        self.is_platform_admin = False

    def suspend(self) -> None:
        """Suspend the user so they can no longer use the platform."""
        if self.is_platform_admin:
            raise CannotSuspendAdmin("Platform administrators cannot be suspended")
        if self.is_suspended:
            raise UserAlreadySuspended("This user is already suspended")
        self.is_suspended = True
        self._events.append(UserSuspended(user_id=self.id))

    def pull_events(self) -> list[DomainEvent]:
        """The events recorded since the last call; each is returned once."""
        events, self._events = self._events, []
        return events

    def change_name(self, name: str) -> None:
        """Change the user's name, enforcing domain invariants."""
        self.name = validate_name(name)

    def change_username(self, username: str) -> None:
        """Change the username. Whether it is free is checked by the database."""
        self.username = validate_username(username)

    def change_bio(self, bio: str | None) -> None:
        """Change or clear the user's short description."""
        self.bio = validate_bio(bio)

    def change_photo_url(self, photo_url: str | None) -> None:
        """Change or clear the user's profile photo URL."""
        self.photo_url = validate_photo_url(photo_url)
