"""API tests for decks, flashcards and study progress (in-memory repository)."""

from uuid import uuid4

MISSING_ID = str(uuid4())


# ----------------------------------------------------------------------- health


def test_health_reports_status(client):
    body = client.get("/api/health").json()
    assert body["status"] == "ok"
    assert body["database"] in {"connected", "unavailable", "not_configured"}
    assert "key" not in str(body).lower()  # never leak secrets


# ------------------------------------------------------------------------ decks


def test_create_deck_with_flashcards(created_deck):
    assert created_deck["title"] == "Cell Structure & Function"
    assert created_deck["difficulty"] == "medium"  # case-insensitive input normalised
    assert created_deck["total_cards"] == 3
    assert [c["position"] for c in created_deck["flashcards"]] == [0, 1, 2]
    assert created_deck["flashcards"][2]["difficulty"] == "hard"
    assert created_deck["flashcards"][2]["topic"] == ""


def test_create_deck_without_cards(client):
    response = client.post("/api/decks", json={"title": "Empty", "subject": "History"})
    assert response.status_code == 201
    assert response.json()["total_cards"] == 0


def test_create_deck_trims_whitespace(client):
    response = client.post("/api/decks", json={"title": "  Algebra  ", "subject": " Maths "})
    assert response.json()["title"] == "Algebra"
    assert response.json()["subject"] == "Maths"


def test_create_deck_validation_errors(client):
    response = client.post("/api/decks", json={"title": "   ", "subject": "Biology"})
    assert response.status_code == 422
    body = response.json()
    assert body["code"] == "invalid_input"
    assert body["errors"][0]["field"] == "title"


def test_create_deck_rejects_unsupported_difficulty(client, deck_payload):
    deck_payload["difficulty"] = "impossible"
    assert client.post("/api/decks", json=deck_payload).status_code == 422


def test_create_deck_rejects_empty_card_text(client, deck_payload):
    deck_payload["flashcards"][0]["answer"] = ""
    response = client.post("/api/decks", json=deck_payload)
    assert response.status_code == 422
    assert response.json()["errors"][0]["field"] == "flashcards.0.answer"


def test_list_decks_newest_first(client):
    client.post("/api/decks", json={"title": "First", "subject": "A"})
    client.post("/api/decks", json={"title": "Second", "subject": "B"})
    titles = [d["title"] for d in client.get("/api/decks").json()]
    assert titles == ["Second", "First"]


def test_list_decks_search_and_subject_filter(client):
    client.post("/api/decks", json={"title": "Cell biology", "subject": "Biology"})
    client.post("/api/decks", json={"title": "World War II", "subject": "History"})
    assert [d["title"] for d in client.get("/api/decks", params={"search": "cell"}).json()] == ["Cell biology"]
    assert [d["title"] for d in client.get("/api/decks", params={"subject": "History"}).json()] == ["World War II"]


def test_get_deck_includes_flashcards(client, created_deck):
    body = client.get(f"/api/decks/{created_deck['id']}").json()
    assert len(body["flashcards"]) == 3
    assert body["flashcards"][0]["question"] == "What is a cell?"


def test_get_deck_not_found(client):
    response = client.get(f"/api/decks/{MISSING_ID}")
    assert response.status_code == 404
    assert response.json() == {"detail": "Deck not found.", "code": "not_found"}


def test_invalid_deck_id_is_rejected(client):
    assert client.get("/api/decks/not-a-uuid").status_code == 422
    assert client.delete("/api/decks/123").status_code == 422


def test_update_deck(client, created_deck):
    response = client.put(f"/api/decks/{created_deck['id']}", json={"title": "Cells 101", "card_type": "QA"})
    assert response.status_code == 200
    assert response.json()["title"] == "Cells 101"
    assert response.json()["card_type"] == "qa"
    assert response.json()["subject"] == "Biology"  # untouched


def test_update_deck_requires_a_field(client, created_deck):
    assert client.put(f"/api/decks/{created_deck['id']}", json={}).status_code == 422


def test_update_deck_rejects_null_title(client, created_deck):
    assert client.put(f"/api/decks/{created_deck['id']}", json={"title": None}).status_code == 422


def test_update_missing_deck(client):
    assert client.put(f"/api/decks/{MISSING_ID}", json={"title": "x"}).status_code == 404


def test_delete_deck_cascades(client, repo, created_deck):
    card_id = created_deck["flashcards"][0]["id"]
    client.post("/api/progress", json={"flashcard_id": card_id, "status": "known"})

    assert client.delete(f"/api/decks/{created_deck['id']}").status_code == 204
    assert client.get(f"/api/decks/{created_deck['id']}").status_code == 404
    assert repo.cards == {} and repo.progress == []
    assert client.delete(f"/api/decks/{created_deck['id']}").status_code == 404


# ------------------------------------------------------------------- flashcards


def test_list_flashcards_for_deck(client, created_deck):
    cards = client.get(f"/api/flashcards/{created_deck['id']}").json()
    assert [c["topic"] for c in cards] == ["Cells", "Organelles", ""]


def test_list_flashcards_missing_deck(client):
    assert client.get(f"/api/flashcards/{MISSING_ID}").status_code == 404


def test_add_flashcard_appends_to_deck(client, created_deck):
    response = client.post(
        "/api/flashcards",
        json={"deck_id": created_deck["id"], "question": "What is DNA?", "answer": "Genetic material."},
    )
    assert response.status_code == 201
    assert response.json()["position"] == 3
    assert client.get(f"/api/decks/{created_deck['id']}").json()["total_cards"] == 4


def test_add_flashcard_to_missing_deck(client):
    response = client.post("/api/flashcards", json={"deck_id": MISSING_ID, "question": "Q?", "answer": "A."})
    assert response.status_code == 404


def test_update_flashcard(client, created_deck):
    card_id = created_deck["flashcards"][0]["id"]
    response = client.put(f"/api/flashcards/{card_id}", json={"answer": "The smallest unit of life.", "difficulty": "Hard"})
    assert response.status_code == 200
    body = response.json()
    assert body["answer"] == "The smallest unit of life."
    assert body["difficulty"] == "hard"
    assert body["question"] == "What is a cell?"


def test_update_flashcard_validation(client, created_deck):
    card_id = created_deck["flashcards"][0]["id"]
    assert client.put(f"/api/flashcards/{card_id}", json={"question": ""}).status_code == 422
    assert client.put(f"/api/flashcards/{card_id}", json={"question": None}).status_code == 422
    assert client.put(f"/api/flashcards/{card_id}", json={}).status_code == 422


def test_update_missing_flashcard(client):
    assert client.put(f"/api/flashcards/{MISSING_ID}", json={"answer": "x"}).status_code == 404


def test_delete_flashcard(client, created_deck):
    card_id = created_deck["flashcards"][1]["id"]
    assert client.delete(f"/api/flashcards/{card_id}").status_code == 204
    assert client.get(f"/api/decks/{created_deck['id']}").json()["total_cards"] == 2
    assert client.delete(f"/api/flashcards/{card_id}").status_code == 404


# --------------------------------------------------------------------- progress


def test_save_progress_and_deck_summary(client, created_deck):
    first, second, _ = (c["id"] for c in created_deck["flashcards"])
    assert client.post("/api/progress", json={"flashcard_id": first, "status": "known"}).status_code == 201
    client.post("/api/progress", json={"flashcard_id": second, "status": "needs_practice"})
    # A later review replaces the card's earlier status.
    client.post("/api/progress", json={"flashcard_id": second, "status": "Known"})

    progress = client.get(f"/api/progress/{created_deck['id']}").json()
    assert progress["known"] == 2
    assert progress["needs_practice"] == 0
    assert progress["not_studied"] == 1
    assert progress["review_count"] == 3
    assert progress["last_studied_at"] is not None

    deck = client.get(f"/api/decks/{created_deck['id']}").json()
    assert deck["known_count"] == 2 and deck["review_count"] == 3


def test_progress_rejects_unknown_status(client, created_deck):
    card_id = created_deck["flashcards"][0]["id"]
    assert client.post("/api/progress", json={"flashcard_id": card_id, "status": "maybe"}).status_code == 422


def test_progress_for_missing_flashcard(client):
    response = client.post("/api/progress", json={"flashcard_id": MISSING_ID, "status": "known"})
    assert response.status_code == 404


def test_progress_for_missing_deck(client):
    assert client.get(f"/api/progress/{MISSING_ID}").status_code == 404


def test_progress_summary(client, created_deck):
    card_id = created_deck["flashcards"][0]["id"]
    client.post("/api/progress", json={"flashcard_id": card_id, "status": "needs_practice"})
    summary = client.get("/api/progress/summary").json()
    assert summary == {
        "total_decks": 1,
        "total_flashcards": 3,
        "total_reviews": 1,
        "cards_reviewed": 1,
        "known": 0,
        "needs_practice": 1,
    }


# ------------------------------------------------------- endpoints for the app


def test_list_decks_with_cards_and_statuses(client, created_deck):
    card_id = created_deck["flashcards"][0]["id"]
    client.post("/api/progress", json={"flashcard_id": card_id, "status": "needs_practice"})

    plain = client.get("/api/decks").json()[0]
    assert "flashcards" not in plain

    deck = client.get("/api/decks", params={"include_cards": True}).json()[0]
    assert [c["status"] for c in deck["flashcards"]] == ["needs_practice", None, None]
    assert deck["session_count"] == 0


def test_replace_flashcards_keeps_progress_of_kept_cards(client, created_deck):
    first, second, third = created_deck["flashcards"]
    client.post("/api/progress", json={"flashcard_id": second["id"], "status": "known"})
    client.post("/api/progress", json={"flashcard_id": third["id"], "status": "known"})

    response = client.put(f"/api/decks/{created_deck['id']}", json={
        "title": "Cells (edited)",
        "flashcards": [
            {"id": second["id"], "question": "What do mitochondria do?", "answer": "Make ATP.", "difficulty": "hard"},
            {"id": first["id"], "question": first["question"], "answer": first["answer"]},
            {"question": "New card?", "answer": "Yes.", "topic": "New"},
        ],
    })
    assert response.status_code == 200, response.text
    deck = response.json()
    cards = deck["flashcards"]
    assert deck["title"] == "Cells (edited)"
    assert [c["question"] for c in cards] == ["What do mitochondria do?", "What is a cell?", "New card?"]
    assert [c["position"] for c in cards] == [0, 1, 2]
    assert cards[0]["id"] == second["id"] and cards[0]["status"] == "known"  # progress kept
    assert cards[0]["answer"] == "Make ATP."
    assert deck["total_cards"] == 3 and deck["known_count"] == 1  # the deleted card's progress went with it


def test_replace_flashcards_validation(client, created_deck):
    url = f"/api/decks/{created_deck['id']}"
    assert client.put(url, json={"flashcards": None}).status_code == 422
    assert client.put(url, json={"flashcards": [{"question": "", "answer": "a"}]}).status_code == 422
    assert client.put(url, json={"flashcards": [{"id": "nope", "question": "q", "answer": "a"}]}).status_code == 422


def test_complete_session(client, created_deck):
    url = f"/api/decks/{created_deck['id']}/sessions"
    assert client.post(url).json()["session_count"] == 1
    assert client.post(url).json()["session_count"] == 2
    assert client.post(f"/api/decks/{MISSING_ID}/sessions").status_code == 404


def test_reset_progress(client, created_deck):
    card_id = created_deck["flashcards"][0]["id"]
    client.post("/api/progress", json={"flashcard_id": card_id, "status": "known"})
    assert client.delete(f"/api/progress/{created_deck['id']}").status_code == 204
    deck = client.get(f"/api/decks/{created_deck['id']}").json()
    assert deck["known_count"] == 0 and deck["review_count"] == 0
    assert deck["total_cards"] == 3  # cards stay
    assert client.delete(f"/api/progress/{MISSING_ID}").status_code == 404
