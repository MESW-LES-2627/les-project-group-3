from uuid import UUID

import pytest

from patas_backend.models.user import (
    CannotSuspendAdmin,
    InvalidUser,
    User,
    UserAlreadySuspended,
    UserSuspended,
)

USER_ID = UUID("0b1f2a3c-4d5e-4f60-8a7b-9c0d1e2f3a4b")


def test_provision_creates_a_regular_user() -> None:
    user = User.provision(id=USER_ID, name="Ana", email="ana@example.com")

    assert (user.id, user.name, user.email) == (USER_ID, "Ana", "ana@example.com")
    assert user.is_platform_admin is False


@pytest.mark.parametrize("name", ["", "   "])
def test_rejects_blank_name(name: str) -> None:
    with pytest.raises(InvalidUser):
        User.provision(id=USER_ID, name=name, email="ana@example.com")


@pytest.mark.parametrize("email", ["", "   ", "no-at-sign", "@example.com"])
def test_rejects_malformed_email(email: str) -> None:
    with pytest.raises(InvalidUser):
        User.provision(id=USER_ID, name="Ana", email=email)


def test_trims_surrounding_whitespace_in_name_and_email() -> None:
    user = User.provision(id=USER_ID, name="  Ana  ", email=" ana@example.com ")

    assert (user.name, user.email) == ("Ana", "ana@example.com")


def test_invariants_hold_when_built_directly() -> None:
    with pytest.raises(InvalidUser):
        User(id=USER_ID, name="   ", email="ana@example.com", username="ana")


def test_change_name_updates_and_trims() -> None:
    user = User.provision(id=USER_ID, name="Ana", email="ana@example.com")
    user.change_name("  Ana Silva  ")
    assert user.name == "Ana Silva"


@pytest.mark.parametrize("name", ["", "   "])
def test_change_name_rejects_blank(name: str) -> None:
    user = User.provision(id=USER_ID, name="Ana", email="ana@example.com")
    with pytest.raises(InvalidUser):
        user.change_name(name)
    assert user.name == "Ana"


def test_a_provisioned_user_gets_a_username_from_the_name() -> None:
    user = User.provision(id=USER_ID, name="Ana Demo", email="ana@example.com")
    assert user.username == "ana_demo"


def test_change_username_keeps_it_as_typed() -> None:
    user = User.provision(id=USER_ID, name="Ana", email="ana@example.com")
    user.change_username("  Ana.Demo  ")
    assert user.username == "Ana.Demo"


def test_change_username_refuses_a_malformed_one_and_keeps_the_old() -> None:
    user = User.provision(id=USER_ID, name="Ana", email="ana@example.com")
    with pytest.raises(InvalidUser):
        user.change_username("ana demo")
    assert user.username == "ana"


def test_a_stored_username_is_checked_when_loaded() -> None:
    with pytest.raises(InvalidUser):
        User(id=USER_ID, name="Ana", email="ana@example.com", username=".ana")


def test_grant_platform_admin_makes_the_user_admin() -> None:
    user = User.provision(id=USER_ID, name="Ana", email="ana@example.com")

    user.grant_platform_admin()

    assert user.is_platform_admin is True


def test_revoke_platform_admin_makes_the_user_regular_again() -> None:
    user = User.provision(id=USER_ID, name="Ana", email="ana@example.com")
    user.grant_platform_admin()

    user.revoke_platform_admin()

    assert user.is_platform_admin is False


def test_change_bio_trims_and_clears_when_blank_or_none() -> None:
    user = User.provision(id=USER_ID, name="Ana", email="ana@example.com")
    assert user.bio is None

    user.change_bio("  Calm home with a fenced yard.  ")
    assert user.bio == "Calm home with a fenced yard."

    user.change_bio("   ")
    assert user.bio is None

    user.change_bio("Short bio")
    user.change_bio(None)
    assert user.bio is None


def test_change_bio_rejects_text_over_500_characters() -> None:
    user = User.provision(id=USER_ID, name="Ana", email="ana@example.com")
    user.change_bio("a" * 500)
    assert user.bio == "a" * 500

    with pytest.raises(InvalidUser, match="500"):
        user.change_bio("a" * 501)
    assert user.bio == "a" * 500


def test_change_photo_url_trims_and_clears_when_blank_or_none() -> None:
    user = User.provision(id=USER_ID, name="Ana", email="ana@example.com")
    assert user.photo_url is None

    user.change_photo_url("  https://pub.r2.dev/users/1/a.jpg  ")
    assert user.photo_url == "https://pub.r2.dev/users/1/a.jpg"

    user.change_photo_url("   ")
    assert user.photo_url is None

    user.change_photo_url("https://pub.r2.dev/users/1/b.png")
    user.change_photo_url(None)
    assert user.photo_url is None


def test_provisioned_user_is_not_suspended() -> None:
    user = User.provision(id=USER_ID, name="Bruno", email="bruno@example.com")

    assert user.is_suspended is False


def test_suspend_marks_regular_user_as_suspended() -> None:
    user = User.provision(id=USER_ID, name="Bruno", email="bruno@example.com")

    user.suspend()

    assert user.is_suspended is True
    assert user.pull_events() == [UserSuspended(user_id=USER_ID)]
    assert user.pull_events() == []


def test_suspend_refuses_platform_admin() -> None:
    admin = User.provision(id=USER_ID, name="Admin", email="admin@example.com")
    admin.grant_platform_admin()

    with pytest.raises(CannotSuspendAdmin):
        admin.suspend()

    assert admin.is_suspended is False
    assert admin.pull_events() == []


def test_suspend_refuses_already_suspended_user() -> None:
    user = User.provision(id=USER_ID, name="Bruno", email="bruno@example.com")
    user.suspend()
    user.pull_events()

    with pytest.raises(UserAlreadySuspended):
        user.suspend()

    assert user.is_suspended is True
    assert user.pull_events() == []
