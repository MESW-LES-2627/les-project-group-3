import io
import struct
import unicodedata
import warnings
from dataclasses import dataclass
from uuid import UUID, uuid4

from PIL import Image, ImageOps, UnidentifiedImageError

from patas_backend.models.conversation.attachment import Attachment, MessageKind
from patas_backend.models.conversation.errors import InvalidFile

# Placeholders until the team agrees (ADR 0030).
MAX_FILE_BYTES = 4 * 1024 * 1024
MAX_PHOTO_SIDE = 2048
# A small file can open into a huge image (a "decompression bomb"): refuse it before
# its pixels are loaded. The browser never sends more than 2048 px a side (about 4
# million pixels); this leaves room for a photo sent without it, and keeps one
# redraw well within the backend's memory.
MAX_PHOTO_PIXELS = 24_000_000
MAX_FILE_NAME = 120
PHOTO_QUALITY = 85
_PHOTO_FORMATS = frozenset({"JPEG", "PNG", "WEBP"})
_PDF_SIGNATURE = b"%PDF-"
_NOT_A_PHOTO_OR_PDF = "only a photo (JPEG, PNG, WebP) or a PDF can be sent"


@dataclass(frozen=True)
class ChatFile:
    """A file someone sends in a conversation, checked and ready to keep.

    The type comes from the bytes, never from the name or what the browser says.
    A photo is redrawn as a new JPEG: it keeps only its pixels, so its location and
    every other EXIF field are gone (AT-25). A PDF is kept as it is.
    """

    kind: MessageKind
    data: bytes
    content_type: str
    extension: str
    name: str

    @classmethod
    def from_upload(cls, data: bytes, name: str) -> "ChatFile":
        if not data:
            raise InvalidFile("the file is empty")
        if len(data) > MAX_FILE_BYTES:
            raise InvalidFile("a file must have at most 4 MB")
        if data.startswith(_PDF_SIGNATURE):
            return cls(
                kind=MessageKind.DOCUMENT,
                data=data,
                content_type="application/pdf",
                extension=".pdf",
                name=_clean_name(name, ".pdf", "document"),
            )
        return cls(
            kind=MessageKind.PHOTO,
            data=_redrawn_photo(data),
            content_type="image/jpeg",
            extension=".jpg",
            name=_clean_name(name, ".jpg", "photo"),
        )

    def attachment_for(self, application_id: UUID) -> Attachment:
        """The file as a message carries it, under a new random key. In a public
        bucket, a key nobody can guess is what keeps the file private."""
        return Attachment(
            kind=self.kind,
            key=f"conversations/{application_id}/{uuid4()}{self.extension}",
            name=self.name,
            size=len(self.data),
            content_type=self.content_type,
        )


def _redrawn_photo(data: bytes) -> bytes:
    try:
        with warnings.catch_warnings():
            # Pillow only warns about a huge image: here it is an error.
            warnings.simplefilter("error", Image.DecompressionBombWarning)
            with Image.open(io.BytesIO(data)) as image:
                if image.format not in _PHOTO_FORMATS:
                    raise InvalidFile(_NOT_A_PHOTO_OR_PDF)
                width, height = image.size  # read from the header, nothing loaded
                if width * height > MAX_PHOTO_PIXELS:
                    raise InvalidFile("the photo is too large")
                # A JPEG can decode straight at a fraction of its size.
                image.draft("RGB", (MAX_PHOTO_SIDE, MAX_PHOTO_SIDE))
                # A phone stores the pixels sideways plus an EXIF "turn me": the
                # EXIF goes, so turn the pixels now. Turned and shrunk in place,
                # before anything else, so only one full-size copy is ever held.
                ImageOps.exif_transpose(image, in_place=True)
                image.thumbnail((MAX_PHOTO_SIDE, MAX_PHOTO_SIDE))
                flat = _on_white(image)
                # Only the pixels: a comment or any other text the file carried
                # would otherwise be written into the new JPEG. No exif= argument
                # either: the new JPEG has no EXIF at all.
                flat.info = {}
                out = io.BytesIO()
                flat.save(out, "JPEG", quality=PHOTO_QUALITY)
                return out.getvalue()
    except InvalidFile:
        raise
    except (
        UnidentifiedImageError,
        OSError,
        # Pillow refuses some broken or crafted files with these too (a text chunk
        # that decompresses too far, a broken PNG): never a server error.
        ValueError,
        SyntaxError,
        EOFError,
        struct.error,
        Image.DecompressionBombError,
        Image.DecompressionBombWarning,
    ) as error:
        raise InvalidFile(_NOT_A_PHOTO_OR_PDF) from error


def _on_white(image: Image.Image) -> Image.Image:
    """JPEG has no transparency: transparent parts become white, not black."""
    if image.mode in ("RGBA", "LA") or "transparency" in image.info:
        rgba = image.convert("RGBA")
        white = Image.new("RGB", rgba.size, "white")
        white.paste(rgba, mask=rgba.getchannel("A"))
        return white
    return image.convert("RGB")


def _clean_name(name: str, extension: str, fallback: str) -> str:
    """The name shown in the conversation: no folders, no control characters, at
    most MAX_FILE_NAME characters, always ending in the stored file's extension."""
    base = name.replace("\\", "/").rsplit("/", 1)[-1]
    base = "".join(c for c in base if not unicodedata.category(c).startswith("C"))
    stem = base.strip()
    if "." in stem:
        stem = stem.rsplit(".", 1)[0].strip()
    if not stem.strip("."):
        stem = fallback
    return stem[: MAX_FILE_NAME - len(extension)] + extension
