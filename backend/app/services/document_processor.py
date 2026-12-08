"""Text extraction from uploaded PDF and TXT files.

Uploads are read into memory with a hard size cap and parsed from bytes:
nothing is written to disk by this module, and the UploadFile (which
Starlette may have spooled to a temporary file) is closed by the route, which
deletes that file.
"""

import logging
import re
from dataclasses import dataclass
from pathlib import PurePath
from typing import Literal

import pymupdf
from fastapi import UploadFile
from starlette.concurrency import run_in_threadpool

from app.core.config import Settings
from app.core.errors import (
    EmptyDocumentError,
    FileTooLargeError,
    UnreadableDocumentError,
    UnsupportedFileError,
)
from app.services.pages import page_marker, strip_markers

logger = logging.getLogger("flashgen.documents")

ALLOWED = {".pdf": "pdf", ".txt": "txt"}
READ_BLOCK = 1024 * 1024
MIN_WORDS = 1


@dataclass(frozen=True)
class ExtractedText:
    filename: str
    file_type: Literal["pdf", "txt"]
    text: str
    pages: int | None
    truncated: bool

    @property
    def characters(self) -> int:
        return len(strip_markers(self.text).strip())

    @property
    def words(self) -> int:
        return len(strip_markers(self.text).split())


async def extract_upload(upload: UploadFile, settings: Settings) -> ExtractedText:
    filename = safe_filename(upload.filename)
    file_type = detect_type(filename)
    data = await read_limited(upload, settings.max_upload_bytes, settings.max_upload_mb)
    if not data.strip():
        raise EmptyDocumentError("This file is empty.")
    # PDF parsing is CPU-bound; keep it off the event loop.
    return await run_in_threadpool(extract_bytes, data, filename, file_type, settings)


def safe_filename(name: str | None) -> str:
    """The base name only (no client path), stripped of control characters."""
    base = PurePath((name or "").replace("\\", "/")).name
    base = re.sub(r"[\x00-\x1f\x7f]", "", base).strip()
    return base[:255] or "upload"


def detect_type(filename: str) -> Literal["pdf", "txt"]:
    suffix = PurePath(filename).suffix.lower()
    if suffix not in ALLOWED:
        raise UnsupportedFileError("Only PDF and TXT files are supported.")
    return ALLOWED[suffix]  # type: ignore[return-value]


async def read_limited(upload: UploadFile, max_bytes: int, max_mb: int) -> bytes:
    """Read the upload, refusing it as soon as it passes the size limit."""
    buffer = bytearray()
    while block := await upload.read(READ_BLOCK):
        buffer.extend(block)
        if len(buffer) > max_bytes:
            raise FileTooLargeError(f"The file is larger than {max_mb} MB.")
    return bytes(buffer)


def extract_bytes(data: bytes, filename: str, file_type: Literal["pdf", "txt"], settings: Settings) -> ExtractedText:
    if file_type == "pdf":
        raw, pages = _pdf_text(data, settings.max_pdf_pages)
    else:
        raw, pages = _txt_text(data), None

    text = clean_text(raw)
    if len(strip_markers(text).split()) < MIN_WORDS:
        if file_type == "pdf":
            raise EmptyDocumentError(
                "No selectable text was found in this PDF. Scanned or image-only PDFs aren't supported yet."
            )
        raise EmptyDocumentError("This file doesn't contain any text.")

    truncated = len(text) > settings.max_material_chars
    if truncated:
        text = text[: settings.max_material_chars].rsplit(None, 1)[0]
    return ExtractedText(filename, file_type, text, pages, truncated)


def _pdf_text(data: bytes, max_pages: int) -> tuple[str, int]:
    if not data.lstrip()[:5] == b"%PDF-":
        raise UnsupportedFileError("This file isn't a valid PDF.")
    try:
        doc = pymupdf.open(stream=data, filetype="pdf")
    except Exception as exc:  # PyMuPDF raises several types for corrupt files
        logger.info("Could not open PDF: %s", type(exc).__name__)
        raise UnreadableDocumentError("This PDF couldn't be read. It may be damaged.") from exc

    with doc:
        if doc.needs_pass:
            raise UnreadableDocumentError("This PDF is password-protected. Remove the password and try again.")
        if doc.page_count > max_pages:
            raise FileTooLargeError(f"This PDF has more than {max_pages} pages.")
        try:
            pages = [page.get_text("text", sort=True) for page in doc]
        except Exception as exc:
            logger.info("Could not extract PDF text: %s", type(exc).__name__)
            raise UnreadableDocumentError("This PDF couldn't be read. It may be damaged.") from exc
        # Each page starts with a [Page N] line so cards can cite their page.
        # Pages without text (blank or image-only) are skipped.
        marked = [f"{page_marker(n)}\n{text.strip()}" for n, text in enumerate(pages, 1) if text.strip()]
        return "\n\n".join(marked), doc.page_count


def _txt_text(data: bytes) -> str:
    if data.startswith((b"\xff\xfe", b"\xfe\xff")):
        return data.decode("utf-16", errors="replace")
    if b"\x00" in data:
        raise UnsupportedFileError("This file doesn't look like plain text.")
    try:
        return data.decode("utf-8-sig")
    except UnicodeDecodeError:
        # Older Windows editors save as cp1252; it decodes any byte sequence.
        return data.decode("cp1252", errors="replace")


def clean_text(text: str) -> str:
    """Normalise whitespace and undo common PDF line-wrapping artefacts."""
    text = text.replace("\r\n", "\n").replace("\r", "\n").replace("\x00", "")
    text = re.sub(r"[ \t\f\v ]+", " ", text)
    text = re.sub(r" *\n *", "\n", text)
    text = re.sub(r"([a-z])-\n([a-z])", r"\1\2", text)  # re-join words hyphenated across lines
    text = re.sub(r"\n{3,}", "\n\n", text)
    return text.strip()
