from dataclasses import dataclass
from enum import StrEnum
from uuid import UUID

from patas_backend.models.animal import AnimalSize, District
from patas_backend.models.matching import EnergyLevel, ExperienceLevel, TimeAway


class InvalidMatchmakerProfile(ValueError):
    """A MatchmakerProfile invariant was violated."""


class HousingType(StrEnum):
    APARTMENT = "apartment"
    HOUSE_NO_YARD = "house_no_yard"
    HOUSE_WITH_YARD = "house_with_yard"


# How much room each housing type gives, on the scale an animal's space is asked in.
_SPACE_OFFERED = {
    HousingType.APARTMENT: AnimalSize.SMALL,
    HousingType.HOUSE_NO_YARD: AnimalSize.MEDIUM,
    HousingType.HOUSE_WITH_YARD: AnimalSize.LARGE,
}


def _choice[E: StrEnum](scale: type[E], field: str, value: object) -> E:
    try:
        return scale(value)
    except ValueError:
        allowed = ", ".join(member.value for member in scale)
        raise InvalidMatchmakerProfile(f"{field} must be one of: {allowed}") from None


def _yes_or_no(field: str, value: object) -> bool:
    # Only a real bool: a truthy string such as "no" must not become True.
    if not isinstance(value, bool):
        raise InvalidMatchmakerProfile(f"{field} must be yes or no")
    return value


def _optional_district(value: object) -> District | None:
    if value is None:
        return None
    return _choice(District, "district", value)


@dataclass
class MatchmakerAnswers:
    """The seven quiz answers about a home, whoever gives them. A visitor's are
    scored and forgotten; a saved profile is these answers owned by a user."""

    housing: HousingType
    activity: EnergyLevel
    time_away: TimeAway
    experience: ExperienceLevel
    has_children: bool
    has_dogs: bool
    has_cats: bool

    def __post_init__(self) -> None:
        # Invariants hold however the answers are built (a visitor's request, a
        # user's save, or a DB row). Every answer is required: no partial answers.
        self.housing = _choice(HousingType, "housing", self.housing)
        self.activity = _choice(EnergyLevel, "activity", self.activity)
        self.time_away = _choice(TimeAway, "time_away", self.time_away)
        self.experience = _choice(ExperienceLevel, "experience", self.experience)
        self.has_children = _yes_or_no("has_children", self.has_children)
        self.has_dogs = _yes_or_no("has_dogs", self.has_dogs)
        self.has_cats = _yes_or_no("has_cats", self.has_cats)

    @property
    def space_offered(self) -> AnimalSize:
        """The housing on the animal's space scale, to compare with its space needed."""
        return _SPACE_OFFERED[self.housing]


@dataclass
class MatchmakerProfile(MatchmakerAnswers):
    """A user's saved answers. One per user, so the user is its identity."""

    user_id: UUID
    # Private to the adopter: it only orders a loose match (US-29). A visitor has
    # no feed to order, so their answers have none.
    district: District | None = None

    def __post_init__(self) -> None:
        super().__post_init__()
        self.district = _optional_district(self.district)

    def is_near(self, district: District | None) -> bool:
        """Whether an animal in this district is in the adopter's own district.

        Unknown on either side is never near.
        """
        return self.district is not None and self.district == district
