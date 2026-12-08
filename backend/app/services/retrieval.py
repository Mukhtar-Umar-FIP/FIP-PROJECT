"""TF-IDF retrieval: narrow long material to the passages worth turning into cards.

Short material (up to `max_chars`) is sent to the model unchanged. Longer
material goes through four steps:

1. **Chunk.** Split the text into windows of `chunk_words` words. Consecutive
   windows overlap by `overlap_words`, so an idea that straddles a boundary
   still appears whole in at least one chunk.
2. **Vectorise.** Fit a TF-IDF model on the chunks. A term scores high in a
   chunk when it is frequent there (TF) but rare across the document (IDF),
   so each vector highlights what is distinctive about its chunk.
3. **Score.** Rank chunks by cosine similarity to the document's centroid
   (how central the chunk is to the material). When the caller gives a query
   such as "light reactions", blend in similarity to the query as well.
4. **Select.** Pick chunks greedily with Maximal Marginal Relevance until the
   character budget is full. MMR trades a chunk's score against its similarity
   to chunks already picked, so the context covers different parts of the
   document instead of five near-identical paragraphs.

The selected chunks are put back in document order, and overlapping or
adjacent chunks are merged, so the model reads coherent excerpts.
"""

import re
from dataclasses import dataclass
from typing import Literal

import numpy as np
from sklearn.feature_extraction.text import TfidfVectorizer

from app.services.pages import PAGE_MARKER, page_at, page_marker, strip_markers

GAP = "\n\n...\n\n"
QUERY_WEIGHT = 0.7  # relevance = 0.7 * query similarity + 0.3 * centrality
MMR_LAMBDA = 0.7  # 1.0 = pure relevance, 0.0 = pure diversity

_TOKEN = re.compile(r"\S+\s*")


@dataclass(frozen=True)
class Chunk:
    index: int
    start: int  # first word (token) index, inclusive
    end: int  # last word index, exclusive
    text: str


@dataclass(frozen=True)
class RetrievalResult:
    context: str
    strategy: Literal["full_text", "tfidf", "sampled"]
    chunks_total: int
    chunks_used: int

    @property
    def is_excerpt(self) -> bool:
        return self.strategy != "full_text"


def chunk_text(text: str, chunk_words: int = 180, overlap_words: int = 40) -> list[Chunk]:
    """Split text into overlapping word windows, keeping the original spacing."""
    if overlap_words >= chunk_words:
        raise ValueError("overlap_words must be smaller than chunk_words")
    tokens = _TOKEN.findall(text.strip())
    if not tokens:
        return []
    step = chunk_words - overlap_words
    chunks: list[Chunk] = []
    start = 0
    while True:
        end = min(start + chunk_words, len(tokens))
        chunks.append(Chunk(len(chunks), start, end, "".join(tokens[start:end]).strip()))
        if end == len(tokens):
            return chunks
        start += step


def select_context(
    text: str,
    *,
    max_chars: int,
    query: str = "",
    chunk_words: int = 180,
    overlap_words: int = 40,
) -> RetrievalResult:
    """Return the material, narrowed with TF-IDF if it exceeds `max_chars`."""
    text = text.strip()
    if len(text) <= max_chars:
        return RetrievalResult(text, "full_text", chunks_total=1, chunks_used=1)

    tokens = _TOKEN.findall(text)
    chunks = chunk_text(text, chunk_words, overlap_words)

    try:
        relevance, similarity = _score(chunks, query)
        selected = _mmr_select(chunks, relevance, similarity, max_chars)
        strategy: Literal["tfidf", "sampled"] = "tfidf"
    except ValueError:
        # No usable vocabulary (e.g. only numbers or stop words): fall back to
        # chunks spread evenly through the document.
        selected = _spread_select(chunks, max_chars)
        strategy = "sampled"

    return RetrievalResult(_assemble(tokens, selected), strategy, len(chunks), len(selected))


def _score(chunks: list[Chunk], query: str) -> tuple[np.ndarray, np.ndarray]:
    """Per-chunk relevance and the chunk-to-chunk cosine similarity matrix."""
    vectorizer = TfidfVectorizer(stop_words="english", sublinear_tf=True, ngram_range=(1, 2))
    # Page markers are bookkeeping, not content: leave them out of the vocabulary.
    matrix = vectorizer.fit_transform(strip_markers(c.text) for c in chunks)  # rows are L2-normalised

    centroid = np.asarray(matrix.mean(axis=0)).ravel()
    norm = np.linalg.norm(centroid)
    centrality = matrix @ (centroid / norm) if norm else np.zeros(len(chunks))
    relevance = np.asarray(centrality).ravel()

    if query.strip():
        query_vec = vectorizer.transform([query])
        if query_vec.nnz:  # ignore queries whose words never occur in the document
            query_sim = (matrix @ query_vec.T).toarray().ravel()
            relevance = QUERY_WEIGHT * query_sim + (1 - QUERY_WEIGHT) * relevance

    similarity = (matrix @ matrix.T).toarray()
    return relevance, similarity


def _mmr_select(chunks: list[Chunk], relevance: np.ndarray, similarity: np.ndarray, max_chars: int) -> list[Chunk]:
    selected: list[int] = []
    candidates = set(range(len(chunks)))
    used = 0
    while candidates:
        def mmr(i: int) -> float:
            redundancy = max((similarity[i, j] for j in selected), default=0.0)
            return MMR_LAMBDA * relevance[i] - (1 - MMR_LAMBDA) * redundancy

        best = max(candidates, key=lambda i: (mmr(i), -i))
        candidates.remove(best)
        cost = len(chunks[best].text) + len(GAP)
        if used + cost > max_chars:
            continue  # too big for what's left; a smaller chunk may still fit
        selected.append(best)
        used += cost
    return [chunks[i] for i in sorted(selected)]


def _spread_select(chunks: list[Chunk], max_chars: int) -> list[Chunk]:
    per_chunk = max(len(c.text) for c in chunks) + len(GAP)
    wanted = max(1, min(len(chunks), max_chars // per_chunk))
    picks = sorted({round(i * (len(chunks) - 1) / max(wanted - 1, 1)) for i in range(wanted)})
    return [chunks[i] for i in picks]


def _assemble(tokens: list[str], chunks: list[Chunk]) -> str:
    """Merge overlapping/adjacent chunks into spans and join them with a gap marker.

    In page-marked text (PDFs), a span that starts part-way through a page is
    prefixed with that page's marker, so every passage says which page it is on.
    """
    spans: list[list[int]] = []
    for chunk in chunks:  # already in document order
        if spans and chunk.start <= spans[-1][1]:
            spans[-1][1] = max(spans[-1][1], chunk.end)
        else:
            spans.append([chunk.start, chunk.end])

    full = "".join(tokens)
    marked = bool(PAGE_MARKER.search(full))
    offsets = [0]
    for token in tokens:
        offsets.append(offsets[-1] + len(token))

    parts = []
    for s, e in spans:
        part = "".join(tokens[s:e]).strip()
        if marked and s > 0 and tokens[s - 1] == "[Page ":
            part = re.sub(r"^\d{1,6}\]\s*", "", part)  # the span began half-way through a marker
        if marked and not PAGE_MARKER.match(part):
            page = page_at(full, offsets[s])
            if page is not None:
                part = f"{page_marker(page)}\n{part}"
        parts.append(part)
    return GAP.join(parts)
