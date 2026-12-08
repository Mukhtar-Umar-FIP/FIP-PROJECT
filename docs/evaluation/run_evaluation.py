"""FlashGen evaluation run.

Sends the sample material in samples/ through the real FastAPI app on this
machine. Text, PDF, TF-IDF, prompt, OpenRouter and validation are all real.
Supabase is the only thing replaced: an in-memory account and database stand
in for it, so nothing is written to the hosted project.

The AI cases call OpenRouter once each and are cached in
results/ai_cache.json. Running the script again replays the cache and spends
no credit. Delete the cache to call the model again.

    cd backend
    .venv/Scripts/python ../docs/evaluation/run_evaluation.py
"""

import hashlib
import io
import json
import sys
import time
from pathlib import Path

HERE = Path(__file__).resolve().parent
BACKEND = HERE.parents[1] / "backend"
sys.path.insert(0, str(BACKEND))

import pymupdf as fitz
from fastapi.testclient import TestClient

from app.api.deps import CurrentUser, get_ai_client, get_auth_service, get_repository
from app.core.config import get_settings
from app.main import app
from app.services.openrouter import Completion, OpenRouterClient
from app.services.retrieval import select_context
from tests.fakes import FakeAuthService, InMemoryRepository

SAMPLES = HERE / "samples"
RESULTS = HERE / "results"
CACHE_FILE = RESULTS / "ai_cache.json"
MAX_LIVE_CALLS = 6  # hard stop on credit use


class CachedAI:
    """The real OpenRouter client, with replies cached on disk by prompt."""

    def __init__(self) -> None:
        self.real = OpenRouterClient(get_settings())
        self.model = self.real.model if hasattr(self.real, "model") else get_settings().openrouter_model
        self.cache = json.loads(CACHE_FILE.read_text("utf-8")) if CACHE_FILE.exists() else {}
        self.live_calls = 0

    async def complete(self, messages, *, json_mode=True):
        key = hashlib.sha256(json.dumps(messages, sort_keys=True).encode()).hexdigest()
        if key in self.cache:
            c = self.cache[key]
            return Completion(c["content"], c["model"], c["finish_reason"])
        if self.live_calls >= MAX_LIVE_CALLS:
            raise RuntimeError("Live AI call limit reached; refusing to spend more credit.")
        self.live_calls += 1
        result = await self.real.complete(messages, json_mode=json_mode)
        self.cache[key] = {"content": result.content, "model": result.model, "finish_reason": result.finish_reason}
        CACHE_FILE.write_text(json.dumps(self.cache, indent=2), "utf-8")
        return result


def build_pdf() -> Path:
    """Render computer-networks.md as a 3-page, text-based PDF (one section per page)."""
    out = SAMPLES / "computer-networks.pdf"
    source = (SAMPLES / "computer-networks.md").read_text("utf-8")
    title, *pages = source.split("\n## ")
    doc = fitz.open()
    for i, section in enumerate(pages):
        page = doc.new_page()
        body = (title.lstrip("# ").strip() + "\n\n" if i == 0 else "") + section.strip()
        page.insert_textbox(fitz.Rect(56, 56, 540, 790), body, fontsize=10.5, fontname="helv")
    doc.save(out)
    return out


def main() -> None:
    RESULTS.mkdir(exist_ok=True)
    pdf_path = build_pdf()
    auth = FakeAuthService()
    user = auth.add_user("evaluator@example.com", name="Evaluator")
    token = auth.issue(user).access_token
    repo = InMemoryRepository(user.id)
    ai = CachedAI()

    async def scoped_repo(current: CurrentUser):
        return repo.for_user(current.id)

    app.dependency_overrides[get_auth_service] = lambda: auth
    app.dependency_overrides[get_repository] = scoped_repo
    app.dependency_overrides[get_ai_client] = lambda: ai

    results: list[dict] = []
    signed_in = {"Authorization": f"Bearer {token}"}

    def record(case_id, title, request, response, started):
        body = response.json()
        results.append({
            "id": case_id,
            "title": title,
            "request": request,
            "status": response.status_code,
            "seconds": round(time.perf_counter() - started, 2),
            "response": body,
        })
        print(f"{case_id}: HTTP {response.status_code}  {title}")

    def text_case(case_id, label, sample, **options):
        material = (SAMPLES / sample).read_text("utf-8")
        payload = {"text": material, **options}
        t = time.perf_counter()
        r = client.post("/api/flashcards/generate", json=payload, headers=signed_in)
        record(case_id, label, {"endpoint": "POST /api/flashcards/generate", "sample": sample, **options}, r, t)

    with TestClient(app, raise_server_exceptions=False) as client:
        # --- AI cases (one model call each, cached) ------------------------------
        text_case("E1", "Lecture notes (text) to flashcards", "photosynthesis.txt",
                  count=5, difficulty="medium", card_type="mixed", subject="Biology", title="Photosynthesis")

        t = time.perf_counter()
        opts = {"count": 5, "difficulty": "medium", "card_type": "qa", "focus": "concepts",
                "subject": "Computer Science", "title": "Computer Networks"}
        with pdf_path.open("rb") as f:
            r = client.post("/api/documents/generate", files={"file": (pdf_path.name, f, "application/pdf")},
                            data={k: str(v) for k, v in opts.items()}, headers=signed_in)
        record("E2", "PDF upload to flashcards", {"endpoint": "POST /api/documents/generate",
                                                  "sample": pdf_path.name, **opts}, r, t)

        text_case("E3", "Material with nothing to study", "not-study-material.txt", count=3)
        text_case("E4", "Prompt-injection attempt inside the notes", "prompt-injection.txt", count=3)

        # --- Safeguard cases (rejected before any model call) --------------------
        t = time.perf_counter()
        r = client.post("/api/flashcards/generate", json={"text": "Mitochondria make ATP.", "count": 5},
                        headers=signed_in)
        record("S1", "Too little material", {"endpoint": "POST /api/flashcards/generate",
                                             "text": "Mitochondria make ATP.", "count": 5}, r, t)

        t = time.perf_counter()
        r = client.post("/api/flashcards/generate", json={"text": "x " * 50, "count": 50}, headers=signed_in)
        record("S2", "Card count above the limit (50 > 30)", {"endpoint": "POST /api/flashcards/generate",
                                                              "count": 50}, r, t)

        t = time.perf_counter()
        r = client.post("/api/documents/extract",
                        files={"file": ("notes.docx", b"PK\x03\x04 fake word file", "application/octet-stream")},
                        headers=signed_in)
        record("S3", "Unsupported file type (.docx)", {"endpoint": "POST /api/documents/extract",
                                                       "file": "notes.docx"}, r, t)

        t = time.perf_counter()
        r = client.post("/api/documents/extract",
                        files={"file": ("renamed.pdf", b"This is plain text pretending to be a PDF.", "application/pdf")},
                        headers=signed_in)
        record("S4", "Text file renamed to .pdf", {"endpoint": "POST /api/documents/extract",
                                                   "file": "renamed.pdf"}, r, t)

        t = time.perf_counter()
        big = io.BytesIO(b"a" * (get_settings().max_upload_bytes + 1024))
        r = client.post("/api/documents/extract", files={"file": ("huge.txt", big, "text/plain")}, headers=signed_in)
        record("S5", f"File over the {get_settings().max_upload_mb} MB limit",
               {"endpoint": "POST /api/documents/extract", "file": "huge.txt"}, r, t)

        t = time.perf_counter()
        r = client.post("/api/flashcards/generate", json={"text": "anything", "count": 3})
        record("S6", "Not signed in", {"endpoint": "POST /api/flashcards/generate", "Authorization": None}, r, t)

        t = time.perf_counter()
        other = auth.add_user("someone-else@example.com", name="Other")
        other_headers = {"Authorization": f"Bearer {auth.issue(other).access_token}"}
        mine = client.post("/api/decks", json={"title": "My private deck", "subject": "Private", "flashcards": [
            {"question": "Q?", "answer": "A."}]}, headers=signed_in).json()
        r = client.get(f"/api/decks/{mine['id']}", headers=other_headers)
        record("S7", "Another user opens my deck", {"endpoint": "GET /api/decks/{id}", "as": "a different account"},
               r, t)

        # --- Extraction and retrieval (no model call) ----------------------------
        t = time.perf_counter()
        with pdf_path.open("rb") as f:
            r = client.post("/api/documents/extract", files={"file": (pdf_path.name, f, "application/pdf")},
                            headers=signed_in)
        body = r.json()
        body["text"] = body["text"][:400] + " ..."
        results.append({"id": "X1", "title": "PDF text extraction", "status": r.status_code,
                        "request": {"endpoint": "POST /api/documents/extract", "sample": pdf_path.name},
                        "seconds": round(time.perf_counter() - t, 2), "response": body})
        print(f"X1: HTTP {r.status_code}  PDF text extraction")

    app.dependency_overrides.clear()

    # TF-IDF on all samples at once, with a small context budget so selection is visible.
    corpus = "\n\n".join((SAMPLES / n).read_text("utf-8") for n in
                         ["photosynthesis.txt", "computer-networks.md", "prompt-injection.txt"])
    retrieval = []
    for query in ["TCP three-way handshake and UDP", "chloroplast pigments", ""]:
        sel = select_context(corpus, max_chars=1500, query=query, chunk_words=120, overlap_words=20)
        retrieval.append({"query": query or "(none: most central passages)", "strategy": sel.strategy,
                          "chunks_total": sel.chunks_total, "chunks_used": sel.chunks_used,
                          "characters_used": len(sel.context), "context_preview": sel.context[:300] + " ..."})
    results.append({"id": "R1", "title": "TF-IDF passage selection (1,500-character budget)", "retrieval": retrieval})
    print("R1: TF-IDF selection")

    (RESULTS / "results.json").write_text(json.dumps(results, indent=2, ensure_ascii=False), "utf-8")
    print(f"\nLive OpenRouter calls this run: {ai.live_calls}. Results: docs/evaluation/results/results.json")


if __name__ == "__main__":
    main()
