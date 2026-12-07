"""TF-IDF chunking and retrieval."""

import pytest

from app.services.retrieval import GAP, chunk_text, select_context


def words(n: int, word: str = "w") -> str:
    return " ".join(f"{word}{i}" for i in range(n))


TOPICS = {
    "photosynthesis": "Photosynthesis uses chlorophyll in chloroplasts to capture light energy and fix carbon dioxide into glucose.",
    "mitosis": "Mitosis divides the nucleus into two identical nuclei through prophase metaphase anaphase and telophase.",
    "enzymes": "Enzymes are protein catalysts whose active site binds a substrate and lowers the activation energy.",
    "respiration": "Cellular respiration oxidises glucose in mitochondria producing ATP water and carbon dioxide.",
    "osmosis": "Osmosis is the diffusion of water across a partially permeable membrane down a water potential gradient.",
}


def textbook(repeats: int = 12) -> str:
    """Five topical sections, each long enough to fill several chunks."""
    return "\n\n".join(" ".join([sentence] * repeats) for sentence in TOPICS.values())


# --------------------------------------------------------------------- chunking


def test_chunks_overlap_and_cover_everything():
    chunks = chunk_text(words(500), chunk_words=100, overlap_words=20)
    assert [c.start for c in chunks] == [0, 80, 160, 240, 320, 400]
    assert chunks[-1].end == 500
    assert chunks[0].text.split()[-20:] == chunks[1].text.split()[:20]


def test_short_text_is_one_chunk():
    chunks = chunk_text("Only a few words.", chunk_words=100, overlap_words=20)
    assert len(chunks) == 1 and chunks[0].text == "Only a few words."


def test_chunking_keeps_original_spacing():
    chunks = chunk_text("Line one.\n\nLine two.", chunk_words=10, overlap_words=2)
    assert chunks[0].text == "Line one.\n\nLine two."


def test_chunking_edge_cases():
    assert chunk_text("   ") == []
    with pytest.raises(ValueError):
        chunk_text("text", chunk_words=10, overlap_words=10)


# -------------------------------------------------------------------- retrieval


def test_short_document_is_passed_through():
    result = select_context("  A short note about cells.  ", max_chars=1000)
    assert result.strategy == "full_text"
    assert result.context == "A short note about cells."
    assert not result.is_excerpt


def test_long_document_is_narrowed_within_budget():
    text = textbook()
    result = select_context(text, max_chars=2500, chunk_words=60, overlap_words=10)
    assert result.strategy == "tfidf" and result.is_excerpt
    assert len(result.context) <= 2500
    assert 0 < result.chunks_used < result.chunks_total


def test_selection_covers_different_topics():
    """MMR should pick chunks from several sections, not five copies of one."""
    result = select_context(textbook(), max_chars=3000, chunk_words=60, overlap_words=10)
    covered = [name for name, sentence in TOPICS.items() if sentence.split()[0] in result.context]
    assert len(covered) >= 3


def test_query_steers_selection():
    # Room for a single chunk: it must be the one about the query.
    one = select_context(textbook(), max_chars=500, query="mitosis anaphase", chunk_words=60, overlap_words=10)
    assert one.chunks_used == 1
    assert "Mitosis" in one.context and "Osmosis" not in one.context

    # Without the query, a different (more central) chunk wins.
    plain = select_context(textbook(), max_chars=500, chunk_words=60, overlap_words=10)
    assert plain.context != one.context


def test_query_with_unknown_words_falls_back_to_centrality():
    result = select_context(textbook(), max_chars=1500, query="quantum chromodynamics", chunk_words=60, overlap_words=10)
    assert result.strategy == "tfidf" and result.context


def test_excerpts_stay_in_document_order_and_adjacent_chunks_merge():
    text = " ".join(f"sentence{i} about topic{i % 7} and idea{i % 13}." for i in range(600))
    result = select_context(text, max_chars=4000, chunk_words=50, overlap_words=10)
    numbers = [int(tok[len("sentence"):]) for tok in result.context.split() if tok.startswith("sentence")]
    assert numbers == sorted(numbers)
    assert len(numbers) == len(set(numbers))  # overlapping text isn't repeated
    assert result.context.count(GAP) < result.chunks_used


def test_text_without_vocabulary_falls_back_to_even_sampling():
    text = " ".join(["the and of to is"] * 2000)  # only stop words
    result = select_context(text, max_chars=1500, chunk_words=50, overlap_words=10)
    assert result.strategy == "sampled"
    assert 0 < len(result.context) <= 1500 + len(GAP)
