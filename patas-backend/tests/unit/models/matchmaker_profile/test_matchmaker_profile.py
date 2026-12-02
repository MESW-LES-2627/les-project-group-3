from uuid import UUID

import pytest

from patas_backend.models.animal import AnimalSize, District
from patas_backend.models.matching import EnergyLevel, ExperienceLevel, TimeAway
from patas_backend.models.matchmaker_profile import (
    HousingType,
    InvalidMatchmakerProfile,
    MatchmakerAnswers,
    MatchmakerProfile,
)

USER_ID = UUID("5d0c7a52-3b1e-4c8f-9a6d-2e4f8b1c7d90")

ANSWERS = (
    "housing", "activity", "time_away", "experience",
    "has_children", "has_dogs", "has_cats",
)  # fmt: skip


def _profile(**overrides: object) -> MatchmakerProfile:
    # Carla's answers from AT-07.
    return MatchmakerProfile(
        **{
            "user_id": USER_ID,
            "housing": HousingType.APARTMENT,
            "activity": EnergyLevel.LOW,
            "time_away": TimeAway.FEW_HOURS,
            "experience": ExperienceLevel.SOME,
            "has_children": False,
            "has_dogs": False,
            "has_cats": True,
            **overrides,
        }
    )


def test_a_complete_profile_keeps_every_answer() -> None:
    profile = _profile()

    assert profile.user_id == USER_ID
    assert profile.housing is HousingType.APARTMENT
    assert profile.activity is EnergyLevel.LOW
    assert profile.time_away is TimeAway.FEW_HOURS
    assert profile.experience is ExperienceLevel.SOME
    assert (profile.has_children, profile.has_dogs, profile.has_cats) == (
        False, False, True,
    )  # fmt: skip


def test_an_answer_given_as_text_becomes_its_value() -> None:
    assert _profile(housing="house_with_yard").housing is HousingType.HOUSE_WITH_YARD


@pytest.mark.parametrize(
    ("field", "value"),
    [
        ("housing", "castle"),
        ("activity", "extreme"),
        ("time_away", "forever"),
        ("experience", "expert"),
    ],
)
def test_a_value_outside_the_scale_is_rejected(field: str, value: str) -> None:
    with pytest.raises(InvalidMatchmakerProfile, match=field):
        _profile(**{field: value})


@pytest.mark.parametrize("field", ANSWERS)
def test_a_missing_answer_is_rejected(field: str) -> None:
    with pytest.raises(InvalidMatchmakerProfile, match=field):
        _profile(**{field: None})


@pytest.mark.parametrize(("field", "value"), [("has_children", "no"), ("has_cats", 1)])
def test_a_household_answer_must_be_yes_or_no(field: str, value: object) -> None:
    # "no" is a truthy string: accepting it would silently mean "yes".
    with pytest.raises(InvalidMatchmakerProfile, match=field):
        _profile(**{field: value})


SPACE_OFFERED = {
    HousingType.APARTMENT: AnimalSize.SMALL,
    HousingType.HOUSE_NO_YARD: AnimalSize.MEDIUM,
    HousingType.HOUSE_WITH_YARD: AnimalSize.LARGE,
}


@pytest.mark.parametrize("housing", HousingType)
def test_housing_offers_a_space_on_the_animals_scale(housing: HousingType) -> None:
    assert _profile(housing=housing).space_offered is SPACE_OFFERED[housing]


def test_more_room_at_home_never_offers_less_space() -> None:
    offered = [_profile(housing=h).space_offered for h in HousingType]

    assert offered == sorted(offered, key=list(AnimalSize).index)


@pytest.mark.parametrize(
    ("field", "value"), [("has_dogs", "no"), ("housing", "castle")]
)
def test_answers_without_a_user_keep_the_profile_invariants(
    field: str, value: object
) -> None:
    # A visitor's answers are never saved, but are checked like a saved profile's.
    answers = {
        "housing": HousingType.APARTMENT,
        "activity": EnergyLevel.LOW,
        "time_away": TimeAway.FEW_HOURS,
        "experience": ExperienceLevel.SOME,
        "has_children": False,
        "has_dogs": False,
        "has_cats": True,
    }
    with pytest.raises(InvalidMatchmakerProfile, match=field):
        MatchmakerAnswers(**{**answers, field: value})  # type: ignore[arg-type]


def test_a_profile_without_a_district_has_none() -> None:
    assert _profile().district is None


@pytest.mark.parametrize("district", District)
def test_any_district_can_be_saved(district: District) -> None:
    assert _profile(district=district.value).district is district


def test_an_unknown_district_is_rejected() -> None:
    with pytest.raises(InvalidMatchmakerProfile, match="district"):
        _profile(district="atlantis")


@pytest.mark.parametrize(
    ("mine", "animals", "near"),
    [
        (District.PORTO, District.PORTO, True),
        (District.PORTO, District.LISBOA, False),
        (District.PORTO, None, False),
        (None, District.PORTO, False),
        # Two unknowns are not the same place.
        (None, None, False),
    ],
)
def test_an_animal_is_near_only_in_the_adopters_own_district(
    mine: District | None, animals: District | None, near: bool
) -> None:
    assert _profile(district=mine).is_near(animals) is near


def test_only_a_saved_profile_has_a_district() -> None:
    # A visitor has no feed to order, so the district is not one of the answers.
    answers = {f: getattr(_profile(), f) for f in ANSWERS}

    assert not hasattr(MatchmakerAnswers(**answers), "district")
