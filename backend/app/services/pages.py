"""Page markers: how page numbers travel with extracted text.

PDF text is extracted with a line such as `[Page 3]` at the start of every
page. The markers survive cleaning, are carried into each passage that
retrieval selects, and let the model say which page each card comes from.
Pasted text and TXT files normally have no markers, so their cards have no
page reference.
"""

import re

PAGE_MARKER = re.compile(r"^\[Page (\d{1,6})\]$", re.MULTILINE)


def page_marker(number: int) -> str:
    return f"[Page {number}]"


def pages_in(text: str) -> set[int]:
    """The page numbers marked in `text`."""
    return {int(n) for n in PAGE_MARKER.findall(text)}


def page_at(text: str, offset: int) -> int | None:
    """The page that character `offset` of `text` falls on, if the text is marked."""
    last = None
    for match in PAGE_MARKER.finditer(text):
        if match.start() > offset:
            break
        last = int(match.group(1))
    return last


def strip_markers(text: str) -> str:
    """The text without page markers (for word counts and TF-IDF)."""
    return PAGE_MARKER.sub(" ", text)
