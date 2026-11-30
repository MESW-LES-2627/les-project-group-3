"""US-22: every file sent in a conversation is checked, and a photo is cleaned, before
anyone can see it. Images are built in memory with Pillow."""

import io
import random

import pytest
from PIL import Image
from PIL.PngImagePlugin import PngInfo

from patas_backend.models.conversation import (
    MAX_FILE_BYTES,
    MAX_FILE_NAME,
    MAX_PHOTO_SIDE,
    ChatFile,
    InvalidFile,
    MessageKind,
)

GPS_IFD = 0x8825
ORIENTATION = 0x0112
PDF = b"%PDF-1.7\n1 0 obj << /Type /Catalog >> endobj\n%%EOF\n"


def _photo(
    size: tuple[int, int] = (40, 30),
    image_format: str = "JPEG",
    mode: str = "RGB",
    orientation: int | None = None,
    with_location: bool = False,
) -> bytes:
    image = Image.new(mode, size, "red" if mode != "L" else 128)
    exif = Image.Exif()
    if orientation is not None:
        exif[ORIENTATION] = orientation
    if with_location:
        gps = exif.get_ifd(GPS_IFD)
        gps[1] = "N"
        gps[2] = (41.0, 9.0, 0.0)
        gps[3] = "W"
        gps[4] = (8.0, 37.0, 0.0)
    out = io.BytesIO()
    image.save(out, image_format, exif=exif.tobytes())
    return out.getvalue()


def _opened(data: bytes) -> Image.Image:
    image = Image.open(io.BytesIO(data))
    image.load()
    return image


def test_a_photo_loses_its_location() -> None:
    sent = _photo(with_location=True)
    assert _opened(sent).getexif().get_ifd(GPS_IFD)  # the test photo has one

    kept = ChatFile.from_upload(sent, "garden.jpg")

    assert kept.kind is MessageKind.PHOTO
    exif = _opened(kept.data).getexif()
    assert GPS_IFD not in exif
    assert not exif.get_ifd(GPS_IFD)


def test_a_portrait_photo_stays_upright() -> None:
    # A phone keeps the pixels sideways and says "turn me" in the EXIF data. With the
    # EXIF data gone, the pixels themselves must be turned.
    sent = _photo(size=(40, 20), orientation=6)

    kept = ChatFile.from_upload(sent, "portrait.jpg")

    assert _opened(kept.data).size == (20, 40)


def test_a_big_photo_is_shrunk_to_2048() -> None:
    sent = _photo(size=(4000, 3000))

    kept = ChatFile.from_upload(sent, "big.jpg")

    assert _opened(kept.data).size == (MAX_PHOTO_SIDE, 1536)


def test_a_png_is_kept_as_jpeg_on_white() -> None:
    clear = Image.new("RGBA", (10, 10), (0, 0, 0, 0))
    out = io.BytesIO()
    clear.save(out, "PNG")

    kept = ChatFile.from_upload(out.getvalue(), "dog.png")

    image = _opened(kept.data)
    assert image.format == "JPEG"
    assert kept.content_type == "image/jpeg"
    assert kept.extension == ".jpg"
    assert kept.name == "dog.jpg"
    red, green, blue = image.convert("RGB").getpixel((5, 5))
    assert min(red, green, blue) > 240  # white, not black


def test_a_webp_photo_is_accepted() -> None:
    kept = ChatFile.from_upload(_photo(image_format="WEBP"), "cat.webp")

    assert kept.kind is MessageKind.PHOTO


def test_a_pdf_is_kept_as_it_is() -> None:
    kept = ChatFile.from_upload(PDF, "vaccines.pdf")

    assert kept.kind is MessageKind.DOCUMENT
    assert kept.data == PDF
    assert kept.content_type == "application/pdf"
    assert kept.extension == ".pdf"
    assert kept.name == "vaccines.pdf"


def _gif() -> bytes:
    out = io.BytesIO()
    Image.new("RGB", (4, 4)).save(out, "GIF")
    return out.getvalue()


@pytest.mark.parametrize(
    "data",
    [
        b"",
        b"just some text",
        b'<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>',
        _gif(),
        b"\xff\xd8\xff\xe0 a broken jpeg",
    ],
    ids=["empty", "text", "svg", "gif", "broken-jpeg"],
)
def test_other_files_are_refused(data: bytes) -> None:
    with pytest.raises(InvalidFile):
        ChatFile.from_upload(data, "file")


def test_a_file_of_4_mb_is_kept() -> None:
    data = PDF + b"0" * (MAX_FILE_BYTES - len(PDF))

    assert ChatFile.from_upload(data, "scan.pdf").data == data


def test_a_file_over_4_mb_is_refused() -> None:
    with pytest.raises(InvalidFile):
        ChatFile.from_upload(PDF + b"0" * MAX_FILE_BYTES, "scan.pdf")


def test_a_small_file_with_too_many_pixels_is_refused() -> None:
    # About 40 KB on disk, but 42 million pixels once opened.
    sent = _photo(size=(7000, 6000), image_format="PNG", mode="L")
    assert len(sent) < MAX_FILE_BYTES

    with pytest.raises(InvalidFile):
        ChatFile.from_upload(sent, "bomb.png")


@pytest.mark.parametrize(
    ("sent", "kept"),
    [
        ('../../etc/\x00pass"wd.pdf', 'pass"wd.pdf'),
        ("C:\\Users\\bruno\\Desktop\\vaccines.pdf", "vaccines.pdf"),
        ("  boletim de vacinação.pdf  ", "boletim de vacinação.pdf"),
        ("vaccines", "vaccines.pdf"),
        ("", "document.pdf"),
        ("../", "document.pdf"),
        ("x" * 300 + ".pdf", "x" * (MAX_FILE_NAME - 4) + ".pdf"),
    ],
)
def test_a_document_name_is_cleaned(sent: str, kept: str) -> None:
    assert ChatFile.from_upload(PDF, sent).name == kept


@pytest.mark.parametrize(
    ("sent", "kept"),
    [("IMG_2041.HEIC.png", "IMG_2041.HEIC.jpg"), ("", "photo.jpg")],
)
def test_a_photo_name_ends_in_jpg(sent: str, kept: str) -> None:
    assert ChatFile.from_upload(_photo(), sent).name == kept


# Final review: crafted or broken images are refused, never a server error, and a
# redrawn photo keeps nothing of the original but its pixels.


def test_a_png_with_a_huge_text_chunk_is_refused() -> None:
    # A few kB on disk; its text chunk decompresses to 2 MB (Pillow refuses > 1 MB).
    info = PngInfo()
    info.add_text("note", "a" * 2_000_000, zip=True)
    out = io.BytesIO()
    Image.new("RGB", (10, 10)).save(out, "PNG", pnginfo=info)
    assert len(out.getvalue()) < 100_000

    with pytest.raises(InvalidFile):
        ChatFile.from_upload(out.getvalue(), "note.png")


def test_a_png_cut_after_its_first_data_chunk_is_refused() -> None:
    # Noise does not compress, so Pillow writes it in several data chunks.
    noise = Image.frombytes(
        "RGB", (300, 300), random.Random(7).randbytes(300 * 300 * 3)
    )
    out = io.BytesIO()
    noise.save(out, "PNG")
    data = out.getvalue()
    first = data.index(b"IDAT") - 4  # the chunk starts with its 4-byte length
    length = int.from_bytes(data[first : first + 4], "big")
    end_of_first = first + 12 + length
    assert data.find(b"IDAT", end_of_first) != -1  # the test image has a second one

    with pytest.raises(InvalidFile):
        ChatFile.from_upload(data[:end_of_first], "cut.png")


@pytest.mark.parametrize("image_format", ["JPEG", "PNG"])
def test_a_comment_in_the_photo_is_not_kept(image_format: str) -> None:
    out = io.BytesIO()
    if image_format == "JPEG":
        Image.new("RGB", (40, 30), "red").save(out, "JPEG", comment=b"Rua X, 12")
    else:
        info = PngInfo()
        info.add_text("comment", "Rua X, 12")
        Image.new("RGB", (40, 30), "red").save(out, "PNG", pnginfo=info)
    assert b"Rua X, 12" in out.getvalue()

    kept = ChatFile.from_upload(out.getvalue(), "home.jpg")

    assert b"Rua X, 12" not in kept.data
    assert "comment" not in _opened(kept.data).info


def test_a_photo_over_24_million_pixels_is_refused() -> None:
    sent = _photo(size=(6000, 4001), image_format="PNG", mode="L")

    with pytest.raises(InvalidFile):
        ChatFile.from_upload(sent, "big.png")


def test_a_photo_of_24_million_pixels_is_kept_and_shrunk() -> None:
    sent = _photo(size=(6000, 4000), image_format="PNG", mode="L")

    kept = ChatFile.from_upload(sent, "big.png")

    assert _opened(kept.data).size == (MAX_PHOTO_SIDE, 1365)
