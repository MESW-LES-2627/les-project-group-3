from dataclasses import dataclass, field, fields, replace
from uuid import UUID, uuid4

from patas_backend.models.animal.enums import (
    AdoptionStatus,
    AnimalCompatibility,
    AnimalSex,
    AnimalSize,
    District,
    FirstTimeOwnerSuitability,
    NeuteredStatus,
    Species,
)
from patas_backend.models.animal.events import AnimalRemovedByAdmin, AnimalUnpublished
from patas_backend.models.animal.match_profile import AnimalMatchProfile
from patas_backend.models.events import DomainEvent
from patas_backend.models.matching.scales import EnergyLevel


class InvalidAnimal(ValueError):
    """An Animal invariant was violated."""


class AnimalUnauthorized(PermissionError):
    """The caller is not the owner of the animal."""


class InvalidAnimalTransition(Exception):
    """The animal's adoption status does not allow this change."""


class AnimalNotAvailable(InvalidAnimalTransition):
    """The animal is not available: it cannot take a request or be reserved."""


def validate_name(name: str) -> str:
    cleaned = name.strip()
    if not cleaned:
        raise InvalidAnimal("name must not be blank")
    return cleaned


def validate_age_in_months(age_in_months: int | None) -> int | None:
    if age_in_months is not None and age_in_months < 0:
        raise InvalidAnimal("age must not be negative")
    return age_in_months


# Placeholder until the team agrees on the limit.
MAX_PHOTOS = 10


def validate_photo_urls(photo_urls: list[str]) -> list[str]:
    if len(photo_urls) > MAX_PHOTOS:
        raise InvalidAnimal(f"an animal can have at most {MAX_PHOTOS} photos")
    if len(set(photo_urls)) != len(photo_urls):
        raise InvalidAnimal("the same photo must not be added twice")
    if any(not url.startswith("https://") for url in photo_urls):
        raise InvalidAnimal("photos must be https URLs")
    return list(photo_urls)


def cover_photo(photo_urls: list[str]) -> str | None:
    """The photo that stands for the animal wherever it is listed: the first one."""
    return photo_urls[0] if photo_urls else None


def validate_optional_text(value: str | None) -> str | None:
    if value is None:
        return None
    cleaned = value.strip()
    return cleaned or None


@dataclass
class Animal:
    id: UUID
    owner_id: UUID
    name: str
    species: Species
    owner_name: str = ""
    owner_username: str = ""
    owner_is_suspended: bool = False
    age_in_months: int | None = None
    adoption_status: AdoptionStatus = AdoptionStatus.AVAILABLE
    is_removed_by_admin: bool = False
    admin_removal_reason: str | None = None
    sex: AnimalSex | None = None
    is_neutered: NeuteredStatus | None = None
    district: District | None = None
    size: AnimalSize | None = None
    activity_level: EnergyLevel | None = None
    space_requirement: AnimalSize | None = None
    shedding: EnergyLevel | None = None
    grooming_needs: EnergyLevel | None = None
    behaves_well_with_children: AnimalCompatibility | None = None
    behaves_well_with_dogs: AnimalCompatibility | None = None
    behaves_well_with_cats: AnimalCompatibility | None = None
    behaves_well_with_other_animals: AnimalCompatibility | None = None
    training_needs: EnergyLevel | None = None
    tolerance_for_time_alone: EnergyLevel | None = None
    noise_level: EnergyLevel | None = None
    suitable_for_first_time_owners: FirstTimeOwnerSuitability | None = None
    special_care_notes: str | None = None
    other_details: str | None = None
    photo_urls: list[str] = field(default_factory=list)

    def __post_init__(self) -> None:
        # Invariants hold however an Animal is built (published or loaded from the DB).
        self.name = validate_name(self.name)
        self.age_in_months = validate_age_in_months(self.age_in_months)
        if self.is_removed_by_admin:
            self.admin_removal_reason = validate_optional_text(
                self.admin_removal_reason
            )
            if self.admin_removal_reason is None:
                raise InvalidAnimal("the removal reason must not be blank")
        elif self.admin_removal_reason is not None:
            raise InvalidAnimal("a non-removed animal cannot have a removal reason")
        self.special_care_notes = validate_optional_text(self.special_care_notes)
        self.other_details = validate_optional_text(self.other_details)
        self.photo_urls = validate_photo_urls(self.photo_urls)
        # Not a dataclass field: it is not part of the animal's data, so asdict()
        # and replace() never see it.
        self._events: list[DomainEvent] = []

    @classmethod
    def publish(
        cls,
        *,
        owner_id: UUID,
        name: str,
        species: Species,
        owner_name: str = "",
        owner_username: str = "",
        age_in_months: int | None = None,
        sex: AnimalSex | None = None,
        is_neutered: NeuteredStatus | None = None,
        district: District | None = None,
        size: AnimalSize | None = None,
        activity_level: EnergyLevel | None = None,
        space_requirement: AnimalSize | None = None,
        shedding: EnergyLevel | None = None,
        grooming_needs: EnergyLevel | None = None,
        behaves_well_with_children: AnimalCompatibility | None = None,
        behaves_well_with_dogs: AnimalCompatibility | None = None,
        behaves_well_with_cats: AnimalCompatibility | None = None,
        behaves_well_with_other_animals: AnimalCompatibility | None = None,
        training_needs: EnergyLevel | None = None,
        tolerance_for_time_alone: EnergyLevel | None = None,
        noise_level: EnergyLevel | None = None,
        suitable_for_first_time_owners: FirstTimeOwnerSuitability | None = None,
        special_care_notes: str | None = None,
        other_details: str | None = None,
        photo_urls: list[str] | None = None,
    ) -> "Animal":
        """Create a new listing. It always starts available, owned by its publisher."""
        return cls(
            id=uuid4(),
            owner_id=owner_id,
            name=name,
            species=species,
            owner_name=owner_name,
            owner_username=owner_username,
            age_in_months=age_in_months,
            sex=sex,
            is_neutered=is_neutered,
            district=district,
            size=size,
            activity_level=activity_level,
            space_requirement=space_requirement,
            shedding=shedding,
            grooming_needs=grooming_needs,
            behaves_well_with_children=behaves_well_with_children,
            behaves_well_with_dogs=behaves_well_with_dogs,
            behaves_well_with_cats=behaves_well_with_cats,
            behaves_well_with_other_animals=behaves_well_with_other_animals,
            training_needs=training_needs,
            tolerance_for_time_alone=tolerance_for_time_alone,
            noise_level=noise_level,
            suitable_for_first_time_owners=suitable_for_first_time_owners,
            special_care_notes=special_care_notes,
            other_details=other_details,
            photo_urls=list(photo_urls) if photo_urls else [],
        )

    @property
    def is_published(self) -> bool:
        """An animal is published if available to the public catalog."""
        return (
            self.adoption_status is not AdoptionStatus.UNAVAILABLE
            and not self.is_removed_by_admin
            and not self.owner_is_suspended
        )

    @property
    def cover_photo_url(self) -> str | None:
        return cover_photo(self.photo_urls)

    def is_owned_by(self, user_id: UUID) -> bool:
        return self.owner_id == user_id

    def edit(
        self,
        by_user_id: UUID,
        *,
        name: str,
        species: Species,
        age_in_months: int | None = None,
        sex: AnimalSex | None = None,
        is_neutered: NeuteredStatus | None = None,
        district: District | None = None,
        size: AnimalSize | None = None,
        activity_level: EnergyLevel | None = None,
        space_requirement: AnimalSize | None = None,
        shedding: EnergyLevel | None = None,
        grooming_needs: EnergyLevel | None = None,
        behaves_well_with_children: AnimalCompatibility | None = None,
        behaves_well_with_dogs: AnimalCompatibility | None = None,
        behaves_well_with_cats: AnimalCompatibility | None = None,
        behaves_well_with_other_animals: AnimalCompatibility | None = None,
        training_needs: EnergyLevel | None = None,
        tolerance_for_time_alone: EnergyLevel | None = None,
        noise_level: EnergyLevel | None = None,
        suitable_for_first_time_owners: FirstTimeOwnerSuitability | None = None,
        special_care_notes: str | None = None,
        other_details: str | None = None,
        photo_urls: list[str] | None = None,
    ) -> None:
        """Replace the description; a field left out is cleared. All or nothing."""
        if not self.is_owned_by(by_user_id):
            raise AnimalUnauthorized("Only the owner can edit this animal")
        # replace() runs the constructor's checks on a copy, so a broken rule
        # leaves this animal untouched.
        edited = replace(
            self,
            name=name,
            species=species,
            age_in_months=age_in_months,
            sex=sex,
            is_neutered=is_neutered,
            district=district,
            size=size,
            activity_level=activity_level,
            space_requirement=space_requirement,
            shedding=shedding,
            grooming_needs=grooming_needs,
            behaves_well_with_children=behaves_well_with_children,
            behaves_well_with_dogs=behaves_well_with_dogs,
            behaves_well_with_cats=behaves_well_with_cats,
            behaves_well_with_other_animals=behaves_well_with_other_animals,
            training_needs=training_needs,
            tolerance_for_time_alone=tolerance_for_time_alone,
            noise_level=noise_level,
            suitable_for_first_time_owners=suitable_for_first_time_owners,
            special_care_notes=special_care_notes,
            other_details=other_details,
            photo_urls=list(photo_urls) if photo_urls else [],
        )
        # Only the declared fields: vars() would also copy the edited copy's empty
        # event list over the events this animal has recorded.
        for f in fields(edited):
            setattr(self, f.name, getattr(edited, f.name))

    def _move(
        self, source: AdoptionStatus, target: AdoptionStatus, action: str
    ) -> None:
        if self.adoption_status is not source:
            raise InvalidAnimalTransition(
                f"an animal that is {self.adoption_status.value} cannot be {action}"
            )
        self.adoption_status = target

    def reserve(self) -> None:
        """An application was accepted for this animal."""
        if self.adoption_status is not AdoptionStatus.AVAILABLE:
            raise AnimalNotAvailable(
                f"an animal that is {self.adoption_status.value} cannot be reserved"
            )
        self.adoption_status = AdoptionStatus.RESERVED

    def release(self) -> None:
        """The accepted application ended without an adoption."""
        self._move(AdoptionStatus.RESERVED, AdoptionStatus.AVAILABLE, "released")

    def mark_adopted(self) -> None:
        """Owner and applicant both confirmed the handover."""
        self._move(AdoptionStatus.RESERVED, AdoptionStatus.ADOPTED, "adopted")

    def ensure_open_to_requests(self) -> None:
        """Raise unless the listing can accept a new adoption request."""
        if self.is_removed_by_admin:
            raise AnimalNotAvailable("this listing was removed by an administrator")
        if self.owner_is_suspended:
            raise AnimalNotAvailable("this listing is no longer available")
        if self.adoption_status is not AdoptionStatus.AVAILABLE:
            raise AnimalNotAvailable(
                f"an animal that is {self.adoption_status.value} cannot be requested"
            )

    def remove_by_admin(self, reason: str) -> None:
        """Remove the listing from public discovery with an admin-provided reason."""
        cleaned_reason = validate_optional_text(reason)
        if cleaned_reason is None:
            raise InvalidAnimal("the removal reason must not be blank")
        if self.is_removed_by_admin:
            raise InvalidAnimalTransition("this listing was already removed")
        self.is_removed_by_admin = True
        self.admin_removal_reason = cleaned_reason
        self._events.append(AnimalRemovedByAdmin(animal_id=self.id))

    def pull_events(self) -> list[DomainEvent]:
        """The events recorded since the last call; each is returned once."""
        events, self._events = self._events, []
        return events

    def unpublish(self, by_user_id: UUID) -> None:
        """Unpublish the listing so it disappears from the catalog.

        Only an available animal can be unpublished: a reserved or adopted one is
        part of an adoption. Unpublishing twice changes nothing.
        """
        if not self.is_owned_by(by_user_id):
            raise AnimalUnauthorized("Only the owner can unpublish this animal")
        if self.adoption_status is AdoptionStatus.UNAVAILABLE:
            return
        self._move(AdoptionStatus.AVAILABLE, AdoptionStatus.UNAVAILABLE, "unpublished")
        self._events.append(AnimalUnpublished(animal_id=self.id))

    def republish(self, by_user_id: UUID) -> None:
        """Republish an owner-unpublished listing, available again.

        The requests closed by unpublishing stay closed. Republishing an available
        animal changes nothing; a reserved or adopted one is refused, and so is an
        admin-removed one: only an administrator could restore it (ADR 0038).
        """
        if not self.is_owned_by(by_user_id):
            raise AnimalUnauthorized("Only the owner can republish this animal")
        if self.is_removed_by_admin:
            raise InvalidAnimalTransition(
                "this listing was removed by an administrator"
            )
        if self.adoption_status is AdoptionStatus.AVAILABLE:
            return
        self._move(AdoptionStatus.UNAVAILABLE, AdoptionStatus.AVAILABLE, "republished")

    def match_profile(self) -> AnimalMatchProfile:
        """This animal on the Matchmaker scales. Built on each call, so it follows
        the animal when it changes."""
        return AnimalMatchProfile.of(self)
