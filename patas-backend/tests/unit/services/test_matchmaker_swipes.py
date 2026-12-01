from uuid import UUID

from patas_backend.models.animal import Animal, District, Species
from patas_backend.models.compatibility import CompatibilityResult
from patas_backend.models.matching import EnergyLevel, ExperienceLevel, TimeAway
from patas_backend.models.matchmaker_profile import HousingType, MatchmakerProfile
from patas_backend.services.matchmaker_swipes import SwipeAnimal, rank_for

OWNER_ID = UUID("c3a1f0d2-7b64-4e19-9d85-0a2b3c4d5e6f")
# The first id sorts first, so only the district can put a later one ahead of it.
FIRST = UUID("10000000-0000-4000-8000-000000000001")
LATER = UUID("f0000000-0000-4000-8000-000000000001")


def _adopter(district: District | None) -> MatchmakerProfile:
    return MatchmakerProfile(
        user_id=UUID("8e1f3b6a-2c4d-4e5f-8a7b-1c2d3e4f5a6b"),
        housing=HousingType.APARTMENT,
        activity=EnergyLevel.MODERATE,
        time_away=TimeAway.HALF_DAY,
        experience=ExperienceLevel.SOME,
        has_children=False,
        has_dogs=False,
        has_cats=False,
        district=district,
    )


def _swipe(
    animal_id: UUID, district: District | None, fit: CompatibilityResult
) -> SwipeAnimal:
    animal = Animal(
        id=animal_id,
        owner_id=OWNER_ID,
        name="Milo",
        species=Species.DOG,
        district=district,
    )
    return SwipeAnimal(animal, fit)


def _ordered(adopter: MatchmakerProfile, *results: SwipeAnimal) -> list[UUID]:
    return [result.animal.id for result in sorted(results, key=rank_for(adopter))]


FIT = CompatibilityResult.scored(75, [])
BETTER_FIT = CompatibilityResult.scored(90, [])
NOT_SUITABLE = CompatibilityResult.excluded("Not safe with children")


def test_between_equal_fits_the_adopters_district_comes_first() -> None:
    far = _swipe(FIRST, District.LISBOA, FIT)
    near = _swipe(LATER, District.PORTO, FIT)

    assert _ordered(_adopter(District.PORTO), far, near) == [LATER, FIRST]


def test_the_district_never_lifts_a_worse_fit() -> None:
    far = _swipe(LATER, District.LISBOA, BETTER_FIT)
    near = _swipe(FIRST, District.PORTO, FIT)

    assert _ordered(_adopter(District.PORTO), near, far) == [LATER, FIRST]


def test_the_district_never_lifts_an_animal_that_is_not_suitable() -> None:
    far = _swipe(LATER, District.LISBOA, FIT)
    near = _swipe(FIRST, District.PORTO, NOT_SUITABLE)

    assert _ordered(_adopter(District.PORTO), near, far) == [LATER, FIRST]


def test_without_a_district_equal_fits_keep_the_id_order() -> None:
    lisboa = _swipe(FIRST, District.LISBOA, FIT)
    porto = _swipe(LATER, District.PORTO, FIT)

    assert _ordered(_adopter(None), porto, lisboa) == [FIRST, LATER]


def test_an_animal_without_a_district_is_never_near() -> None:
    unknown = _swipe(FIRST, None, FIT)
    near = _swipe(LATER, District.PORTO, FIT)

    assert _ordered(_adopter(District.PORTO), unknown, near) == [LATER, FIRST]
