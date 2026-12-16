class InvalidUser(ValueError):
    """A User invariant was violated."""


class CannotSuspendAdmin(Exception):
    """Platform administrators cannot be suspended."""


class UserAlreadySuspended(Exception):
    """The user is already suspended."""


class AccountSuspended(PermissionError):
    """The acting user's account has been suspended."""
