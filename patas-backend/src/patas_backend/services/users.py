from collections.abc import Callable

from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from patas_backend.models.user import User, UserRepository, validate_username


class _UnsetType:
    """Sentinel distinguishing omitted PATCH fields from explicit None."""


UNSET = _UnsetType()


class UserNotFound(Exception):
    """No user has this email yet (they have never used the app after signing up)."""


class UserService:
    """Profile use cases for the logged-in user. Each one owns its transaction."""

    def __init__(self, session_factory: async_sessionmaker[AsyncSession]) -> None:
        self._session_factory = session_factory

    async def update_profile(
        self,
        user: User,
        *,
        name: str | None = None,
        username: str | None = None,
        bio: str | None | _UnsetType = UNSET,
        photo_url: str | None | _UnsetType = UNSET,
    ) -> User:
        """Change one or more profile fields.

        Omitted optional fields (`UNSET`) keep their stored value; passing `None`
        clears `bio` or `photo_url`. Raises InvalidUser for invalid values and
        UsernameTaken when another user has the username; nothing changes then.
        """
        async with self._session_factory.begin() as session:
            repo = UserRepository(session)
            # Locked and reloaded: a concurrent change to another field is kept.
            current = await repo.get_for_update(user.id)
            if name is not None:
                current.change_name(name)
            if username is not None:
                current.change_username(username)
            if not isinstance(bio, _UnsetType):
                current.change_bio(bio)
            if not isinstance(photo_url, _UnsetType):
                current.change_photo_url(photo_url)
            return await repo.update(current)

    async def is_username_available(self, username: str) -> bool:
        """Whether nobody has the username, ignoring case.

        Raises InvalidUser when the username is malformed.
        """
        cleaned = validate_username(username)
        async with self._session_factory() as session:
            return not await UserRepository(session).is_username_taken(cleaned)

    async def grant_platform_admin(self, email: str) -> User:
        """Make the user with this email a platform admin. Safe to repeat.

        Raises UserNotFound when no patas.users row has the email.
        """
        return await self._change_admin_rights(email, User.grant_platform_admin)

    async def revoke_platform_admin(self, email: str) -> User:
        """Make the user with this email a regular user again. Safe to repeat.

        Raises UserNotFound when no patas.users row has the email.
        """
        return await self._change_admin_rights(email, User.revoke_platform_admin)

    async def _change_admin_rights(
        self, email: str, change: Callable[[User], None]
    ) -> User:
        async with self._session_factory.begin() as session:
            repo = UserRepository(session)
            user = await repo.find_by_email_for_update(email)
            if user is None:
                raise UserNotFound(email)
            change(user)
            return await repo.update(user)
