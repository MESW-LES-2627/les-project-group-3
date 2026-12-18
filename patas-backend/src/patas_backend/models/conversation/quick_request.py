from enum import StrEnum


class QuickRequestKind(StrEnum):
    """Predefined one-tap prompts an owner can send to an adopter (US-23)."""

    HOME_PHOTOS = "home_photos"
    OTHER_PETS_PHOTOS = "other_pets_photos"
    MEETING = "meeting"

    @property
    def message_body(self) -> str:
        return _QUICK_REQUEST_BODIES[self]


_QUICK_REQUEST_BODIES: dict[QuickRequestKind, str] = {
    QuickRequestKind.HOME_PHOTOS: "Could you share some photos of your home?",
    QuickRequestKind.OTHER_PETS_PHOTOS: (
        "Could you share some photos of your other pets?"
    ),
    QuickRequestKind.MEETING: "Would you like to arrange a meeting?",
}
