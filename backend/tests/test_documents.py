"""Document upload: PDF/TXT extraction, limits and generation from files."""

import pymupdf
import pytest

from app.core.config import Settings, get_settings
from app.services.document_processor import clean_text, extract_bytes, safe_filename
from tests.conftest import MATERIAL, cards_json


def make_pdf(*pages: str, password: str | None = None) -> bytes:
    doc = pymupdf.open()
    for text in pages:
        page = doc.new_page()
        if text:
            page.insert_textbox(pymupdf.Rect(72, 72, 540, 770), text, fontsize=11)
    if password:
        return doc.tobytes(encryption=pymupdf.PDF_ENCRYPT_AES_256, user_pw=password, owner_pw=password)
    return doc.tobytes()


def upload(client, name: str, data: bytes, path: str = "/api/documents/extract", **form):
    return client.post(path, files={"file": (name, data, "application/octet-stream")}, data=form)


# --------------------------------------------------------------------- extract


def test_extract_pdf(client):
    response = upload(client, "lecture.pdf", make_pdf("Page one about cells.", "Page two about mitochondria."))
    assert response.status_code == 200, response.text
    body = response.json()
    assert body["file_type"] == "pdf" and body["pages"] == 2
    assert "cells" in body["text"] and "mitochondria" in body["text"]
    # Each page is marked so cards can cite it; markers don't count as words.
    assert body["text"].startswith("[Page 1]\nPage one") and "\n[Page 2]\nPage two" in body["text"]
    assert body["words"] == 8 and not body["truncated"]


def test_extract_txt_utf8_with_bom(client):
    response = upload(client, "notes.TXT", "\ufeffCafé notes on osmosis.\r\nSecond line.".encode())
    body = response.json()
    assert response.status_code == 200
    assert body["text"] == "Café notes on osmosis.\nSecond line."
    assert body["file_type"] == "txt" and body["pages"] is None


def test_extract_txt_legacy_encoding(client):
    response = upload(client, "notes.txt", "Résumé of naïve theory.".encode("cp1252"))
    assert response.json()["text"] == "Résumé of naïve theory."


def test_filename_is_sanitised(client):
    response = upload(client, "C:\\Users\\me\\..\\secret\\notes.txt", b"Some text.")
    assert response.json()["filename"] == "notes.txt"


@pytest.mark.parametrize("name", ["slides.pptx", "image.png", "script.exe", "notes", "notes.pdf.exe"])
def test_unsupported_types_are_rejected(client, name):
    response = upload(client, name, b"data")
    assert response.status_code == 415
    assert response.json()["code"] == "unsupported_file"


def test_fake_pdf_is_rejected(client):
    response = upload(client, "notes.pdf", b"This is really a text file.")
    assert response.status_code == 415


def test_binary_txt_is_rejected(client):
    assert upload(client, "notes.txt", b"MZ\x00\x01\x02binary").status_code == 415


@pytest.mark.parametrize("data", [b"", b"   \n\t  "])
def test_empty_files_are_rejected(client, data):
    response = upload(client, "empty.txt", data)
    assert response.status_code == 422
    assert response.json()["code"] == "empty_document"


def test_pdf_without_text_is_rejected(client):
    response = upload(client, "scan.pdf", make_pdf("", ""))
    assert response.status_code == 422
    assert "Scanned" in response.json()["detail"]


def test_corrupt_pdf_is_rejected(client):
    response = upload(client, "broken.pdf", b"%PDF-1.7\n garbage garbage")
    assert response.status_code == 422
    assert response.json()["code"] == "unreadable_document"


def test_password_protected_pdf_is_rejected(client):
    response = upload(client, "locked.pdf", make_pdf("Secret notes.", password="pw"))
    assert response.status_code == 422
    assert "password" in response.json()["detail"]


def test_missing_file_is_rejected(client):
    assert client.post("/api/documents/extract").status_code == 422


# ----------------------------------------------------------------------- limits


def test_oversized_upload_is_rejected_by_route(client):
    """Bodies over the per-file limit (but under the request limit) are refused while reading."""
    data = b"a " * (5 * 1024 * 1024 + 10)  # just over 10 MB
    response = upload(client, "big.txt", data)
    assert response.status_code == 413
    assert response.json()["code"] == "file_too_large"


def test_oversized_request_is_rejected_before_parsing(client):
    data = b"a" * (12 * 1024 * 1024)
    response = upload(client, "huge.txt", data)
    assert response.status_code == 413
    assert "10 MB" in response.json()["detail"]


def test_long_documents_are_truncated():
    settings = Settings(_env_file=None, max_material_chars=1000)
    doc = extract_bytes(("word " * 1000).encode(), "long.txt", "txt", settings)
    assert doc.truncated and len(doc.text) <= 1000


def test_too_many_pdf_pages():
    from app.core.errors import FileTooLargeError

    with pytest.raises(FileTooLargeError):
        extract_bytes(make_pdf("a", "b", "c"), "x.pdf", "pdf", Settings(_env_file=None, max_pdf_pages=2))


# -------------------------------------------------------------------- cleaning


def test_clean_text():
    raw = "Photo-\nsynthesis   happens\r\n\r\n\r\n\r\nin  chloroplasts.\x00 Well-\nKnown."
    assert clean_text(raw) == "Photosynthesis happens\n\nin chloroplasts. Well-\nKnown."


def test_safe_filename():
    assert safe_filename("../../etc/passwd.txt") == "passwd.txt"
    assert safe_filename("bad\x00name\n.txt") == "badname.txt"
    assert safe_filename(None) == "upload"


# ------------------------------------------------------------------ generation


def test_generate_from_document(client, ai):
    ai.replies.append(cards_json(5))
    response = upload(
        client, "photosynthesis.txt", MATERIAL.encode(), path="/api/documents/generate",
        count="5", difficulty="Hard", card_type="qa", include_topics="false", subject="Biology",
    )
    assert response.status_code == 200, response.text
    body = response.json()
    assert body["generated"] == 5
    assert all(card["topic"] == "" for card in body["flashcards"])
    assert body["document"]["filename"] == "photosynthesis.txt"
    assert "text" not in body["document"]
    assert "chloroplasts" in ai.last_prompt and "hard: application" in ai.last_prompt


def test_generate_from_pdf_uses_defaults(client, ai):
    ai.replies.append(cards_json(10))
    response = upload(client, "notes.pdf", make_pdf(MATERIAL), path="/api/documents/generate")
    assert response.status_code == 200, response.text
    assert response.json()["generated"] == 10
    assert response.json()["document"]["pages"] == 1


def test_generate_from_document_validates_options(client, ai):
    response = upload(client, "n.txt", MATERIAL.encode(), path="/api/documents/generate", count="99")
    assert response.status_code == 422
    assert ai.calls == []


def test_generate_from_document_rejects_bad_file_before_calling_ai(client, ai):
    response = upload(client, "n.docx", b"x", path="/api/documents/generate")
    assert response.status_code == 415
    assert ai.calls == []


def test_upload_limit_comes_from_settings(monkeypatch):
    monkeypatch.setenv("MAX_UPLOAD_MB", "2")
    get_settings.cache_clear()
    try:
        assert get_settings().max_upload_bytes == 2 * 1024 * 1024
    finally:
        get_settings.cache_clear()
