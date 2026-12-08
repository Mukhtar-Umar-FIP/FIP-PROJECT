# FlashGen API

The backend for FlashGen. It turns study material (pasted text, PDF or TXT) into flashcards with an LLM, and stores each user's decks and study progress.

- **FastAPI** serves the REST API on port 8000.
- **Supabase** provides PostgreSQL for the data and Supabase Auth for accounts.
- **OpenRouter** generates the cards, with any model it offers.
- **PyMuPDF** reads PDFs.
- **scikit-learn TF-IDF** picks the most useful passages from long documents.

No LangChain, no vector database: retrieval is a small TF-IDF ranker you can read in one file ([app/services/retrieval.py](app/services/retrieval.py)).

```
React app ──HTTP + Bearer token──▶ FastAPI ──▶ Supabase Auth   (sign-up, sign-in, token checks)
 (only knows VITE_API_URL)             │  ├──▶ Supabase Postgres (service-role key, per-user queries)
                                       │  └──▶ OpenRouter        (flashcard generation)
                                       └─ PyMuPDF + TF-IDF       (documents, retrieval)
```

The browser never sees a Supabase or OpenRouter key. All secrets stay in `backend/.env`.

---

## Contents

1. [Setup](#setup)
2. [Supabase](#supabase)
3. [OpenRouter](#openrouter)
4. [Configuration](#configuration)
5. [Endpoints](#endpoints)
6. [Sample requests](#sample-requests)
7. [How generation works](#how-generation-works)
8. [Prompt design](#prompt-design)
9. [TF-IDF retrieval](#tf-idf-retrieval)
10. [Security](#security)
11. [Testing](#testing)
12. [Project structure](#project-structure)
13. [Troubleshooting](#troubleshooting)

---

## Setup

You need Python 3.12 or newer, plus a Supabase project and an OpenRouter account (both have free tiers).

```bash
cd backend
python -m venv .venv
.venv\Scripts\activate            # Windows
# source .venv/bin/activate       # macOS / Linux
pip install -r requirements.txt

copy .env.example .env            # Windows  (cp on macOS / Linux)
# Fill in .env as described below, then:
uvicorn app.main:app --reload --port 8000
```

- API: http://localhost:8000/api
- Interactive docs (try every endpoint in the browser): http://localhost:8000/docs
- Health check: http://localhost:8000/api/health

In another terminal, start the React app from the project root:

```bash
npm install
npm run dev                       # http://localhost:5173
```

The app reads `VITE_API_URL` from `.env.local` (default `http://localhost:8000`).

---

## Supabase

### 1. Create the tables

In the Supabase dashboard, open **SQL Editor → New query**, paste in [supabase/schema.sql](supabase/schema.sql) and click **Run**.

The script is idempotent: run it again after pulling changes and it updates functions and views without losing data. It upgrades a database created by the earlier single-user schema, too.

What it creates:

| Object | Purpose |
|---|---|
| `decks` | `id`, `user_id` → `auth.users`, `title`, `subject`, `description`, `difficulty`, `card_type`, `total_cards`, `session_count`, timestamps |
| `flashcards` | `id`, `deck_id` → `decks` (cascade), `question`, `answer`, `difficulty`, `topic`, `position`, timestamps |
| `study_progress` | `id`, `flashcard_id` → `flashcards` (cascade), `status` (`known` / `needs_practice`), `reviewed_at`. One row per review, so history is kept. |
| `latest_card_status` (view) | Each card's most recent status |
| `deck_summaries` (view) | Decks with known / needs-practice / review counts |
| Triggers | Keep `updated_at`, `position` and `total_cards` correct automatically |
| Functions | `create_deck_with_flashcards`, `replace_deck_flashcards`, `reset_deck_progress`, `complete_study_session`, `get_progress_summary`. Each runs in one transaction and checks the deck belongs to the user. |

Check constraints mirror the API's validation (lengths, allowed values), so bad data can't get in even by another route.

Indexes cover the hot paths:
- a user's decks, newest first;
- a deck's cards in order;
- a card's latest review.

Deleting a user deletes their decks, cards and progress (`on delete cascade`).

> **Upgrading from the single-user schema?** Decks created before accounts existed have no owner, so nobody sees them. To give them to your account, find your user id under **Authentication → Users** and run:
> `update public.decks set user_id = '<your user id>' where user_id is null;`

### 2. Keys

Open **Project Settings → API Keys** and copy two values into `backend/.env`:

```env
SUPABASE_URL=https://<project-ref>.supabase.co
SUPABASE_SERVICE_ROLE_KEY=<secret key>
```

For the key, use either:
- the **secret** key (`sb_secret_…`), or
- the legacy **service_role** key (`eyJ…`).

The **publishable / anon** key will not work, and the frontend doesn't need it.

The service-role key bypasses Row Level Security, so it must never leave the backend. Every table has RLS enabled with **no policies**, so the public keys can read or write nothing. All access goes through this API, which scopes every query to the signed-in user.

### 3. Authentication settings

In **Authentication → Sign In / Providers**, keep **Email** enabled.

**Confirm email** decides what happens after sign-up:

| Setting | Behaviour |
|---|---|
| On (Supabase default) | Sign-up returns no session; the user gets an email, clicks the link and lands on FlashGen signed in. |
| Off (handy while developing) | Sign-up signs the user straight in. |

If you keep confirmation on, open **Authentication → URL Configuration** and set:

- **Site URL**: `http://localhost:5173`
- **Redirect URLs**: add `http://localhost:5173/sign-in`

The confirmation link then returns to `/sign-in`, which finishes signing the user in.

Supabase's built-in email service only sends a few emails per hour and is meant for testing. For real users, set up custom SMTP under **Authentication → Emails**.

---

## OpenRouter

1. Create a key at https://openrouter.ai/keys and add credit if your model isn't free.
2. Put it in `backend/.env`:

```env
OPENROUTER_API_KEY=sk-or-…
OPENROUTER_MODEL=openai/gpt-4o-mini
```

Any model id from https://openrouter.ai/models works. Models that support JSON mode are the most reliable; `openai/gpt-4o-mini` is a good, cheap default. Restart uvicorn after changing `.env`. `/api/health` reports `"ai_configured": true` when a key is set.

---

## Configuration

All settings come from environment variables or `backend/.env` ([app/core/config.py](app/core/config.py)). A blank value (`KEY=`) means "not set".

| Variable | Default | |
|---|---|---|
| `SUPABASE_URL` | | Required |
| `SUPABASE_SERVICE_ROLE_KEY` | | Required, backend only |
| `OPENROUTER_API_KEY` | | Required for generation |
| `OPENROUTER_MODEL` | `openai/gpt-4o-mini` | |
| `FRONTEND_URL` | `http://localhost:5173` | Allowed CORS origin. Also used for the email confirmation redirect. |
| `EXTRA_CORS_ORIGINS` | | Comma-separated extra origins |
| `OPENROUTER_TIMEOUT_SECONDS` | `60` | |
| `OPENROUTER_MAX_TOKENS` | `6000` | |
| `OPENROUTER_TEMPERATURE` | `0.3` | Low: grounded, consistent cards |
| `DATABASE_TIMEOUT_SECONDS` | `10` | Supabase REST and Auth calls |
| `MAX_UPLOAD_MB` | `10` | Largest PDF/TXT upload |
| `MAX_PDF_PAGES` | `500` | |
| `MAX_MATERIAL_CHARS` | `200000` | Longer documents are cut here |
| `MAX_CONTEXT_CHARS` | `12000` | Material longer than this goes through TF-IDF retrieval |
| `CHUNK_WORDS` / `CHUNK_OVERLAP_WORDS` | `180` / `40` | Retrieval chunking |

---

## Endpoints

Everything is under `/api`. Every endpoint except `health` and the sign-up, sign-in and refresh endpoints needs an `Authorization: Bearer <access_token>` header. The full schema is at `/docs`.

### Auth

| Method | Path | |
|---|---|---|
| `POST` | `/auth/signup` | `{name, email, password}`. Returns `{session, confirmation_required, message}`. |
| `POST` | `/auth/login` | `{email, password}`. Returns `{access_token, refresh_token, expires_at, user}`. |
| `POST` | `/auth/refresh` | `{refresh_token}` → a new session. Access tokens last about 1 hour; each refresh token works once. |
| `POST` | `/auth/logout` | Revokes the session. |
| `GET` | `/auth/me` | The signed-in user `{id, email, name, institution}`. |
| `PUT` | `/auth/me` | Update `name` and/or `institution`. |

### Decks

| Method | Path | |
|---|---|---|
| `GET` | `/decks` | Your decks, newest first, with progress counts. `?search=` matches title or subject; `?subject=` filters exactly; `?include_cards=true` adds each deck's cards and their latest status. |
| `POST` | `/decks` | Create a deck, optionally with up to 200 `flashcards`, in one transaction. |
| `GET` | `/decks/{id}` | A deck with its cards. |
| `PUT` | `/decks/{id}` | Update fields. Send `flashcards` to replace the card list in one transaction: cards with an existing `id` are edited and keep their progress, cards without one are added, and cards left out are deleted. |
| `DELETE` | `/decks/{id}` | Deletes the deck, its cards and progress. |
| `POST` | `/decks/{id}/sessions` | Count a finished study session. |

### Flashcards

| Method | Path | |
|---|---|---|
| `POST` | `/flashcards/generate` | Generate draft cards from text (see below). Nothing is saved. |
| `GET` | `/flashcards/{deck_id}` | A deck's cards. |
| `POST` | `/flashcards` | Add a card: `{deck_id, question, answer, difficulty?, topic?}`. |
| `PUT` | `/flashcards/{id}` | Edit a card. |
| `DELETE` | `/flashcards/{id}` | Delete a card. |

### Documents

| Method | Path | |
|---|---|---|
| `POST` | `/documents/extract` | Multipart `file` (PDF or TXT). Returns `{filename, file_type, pages, characters, words, truncated, text}`. |
| `POST` | `/documents/generate` | Multipart `file`, plus the generation options as form fields. Returns the cards and the document info. |

### Progress

| Method | Path | |
|---|---|---|
| `POST` | `/progress` | `{flashcard_id, status: "known" \| "needs_practice"}` |
| `GET` | `/progress/summary` | `{total_decks, total_flashcards, total_reviews, cards_reviewed, known, needs_practice}` |
| `GET` | `/progress/{deck_id}` | Known, needs practice and not-studied counts, plus each card's latest status. |
| `DELETE` | `/progress/{deck_id}` | Reset a deck's study history; its cards stay. |

### Health

`GET /health` returns `{status, service, version, database, ai_configured}`. `database` is `connected`, `unavailable` or `not_configured`.

### Generation options

`POST /flashcards/generate` takes these fields. `POST /documents/generate` takes the same ones as form fields, without `text`.

| Field | Default | |
|---|---|---|
| `text` | | Study material, up to 200,000 characters |
| `count` | `10` | 1–30 |
| `difficulty` | `medium` | `easy` / `medium` / `hard` (any case) |
| `card_type` | `mixed` | `qa` / `definitions` / `mixed` |
| `focus` | `balanced` | `balanced` / `concepts` / `details` |
| `include_topics` | `true` | Label each card with a short topic |
| `title`, `subject` | `""` | Context for the model |
| `query` | `""` | Optional steer for retrieval, e.g. `"light reactions"` |

The response is `{flashcards, requested, generated, notice, model, retrieval}`:
- `notice` explains when the material supported fewer cards than requested.
- `retrieval` describes how long material was narrowed down.

### Errors

Every error has the same shape:

```json
{ "detail": "A message you can show the user.", "code": "stable_machine_code" }
```

Validation errors (422) also include `errors: [{field, message}]`. Codes:

| Area | Codes |
|---|---|
| Requests | `invalid_input`, `not_found`, `rate_limited` |
| Accounts | `unauthorized`, `invalid_credentials`, `email_not_confirmed`, `email_taken`, `auth_unavailable` |
| Generation | `insufficient_material`, `ai_unavailable`, `ai_error`, `ai_timeout` |
| Uploads | `unsupported_file`, `file_too_large`, `empty_document`, `unreadable_document` |
| Server | `database_unavailable`, `database_error`, `internal_error` |

---

## Sample requests

These use bash and `curl`. With PowerShell, use `curl.exe` and adjust the quoting.

```bash
API=http://localhost:8000/api

# Create an account (with email confirmation off, this also signs you in)
curl -s -X POST $API/auth/signup -H "Content-Type: application/json" \
  -d '{"name":"Ada Lovelace","email":"ada@example.com","password":"analytical-engine"}'

# Sign in and keep the access token
TOKEN=$(curl -s -X POST $API/auth/login -H "Content-Type: application/json" \
  -d '{"email":"ada@example.com","password":"analytical-engine"}' | python -c "import sys,json; print(json.load(sys.stdin)['access_token'])")
AUTH="Authorization: Bearer $TOKEN"

# Generate cards from text
curl -s -X POST $API/flashcards/generate -H "$AUTH" -H "Content-Type: application/json" -d '{
  "text": "Photosynthesis converts light energy into chemical energy in the chloroplasts. The light-dependent reactions in the thylakoid membranes produce ATP and NADPH and release oxygen. The Calvin cycle in the stroma uses them to fix carbon dioxide into glucose.",
  "count": 5, "difficulty": "medium", "card_type": "mixed", "title": "Photosynthesis", "subject": "Biology"
}'

# Generate cards from a PDF
curl -s -X POST $API/documents/generate -H "$AUTH" \
  -F "file=@lecture-4.pdf" -F "count=10" -F "difficulty=hard" -F "card_type=qa"

# Just read a document's text
curl -s -X POST $API/documents/extract -H "$AUTH" -F "file=@notes.txt"

# Save a deck
curl -s -X POST $API/decks -H "$AUTH" -H "Content-Type: application/json" -d '{
  "title": "Photosynthesis", "subject": "Biology", "difficulty": "medium", "card_type": "mixed",
  "flashcards": [
    {"question": "Where does the Calvin cycle take place?", "answer": "In the stroma of the chloroplast.", "difficulty": "easy", "topic": "Calvin cycle"}
  ]
}'

# Your decks, with cards
curl -s "$API/decks?include_cards=true" -H "$AUTH"

# Record a review, then see the totals
curl -s -X POST $API/progress -H "$AUTH" -H "Content-Type: application/json" \
  -d '{"flashcard_id": "<card id>", "status": "known"}'
curl -s $API/progress/summary -H "$AUTH"

# Sign out
curl -s -X POST $API/auth/logout -H "$AUTH"
```

---

## How generation works

```
text or file ─▶ extract & clean ─▶ TF-IDF retrieval ─▶ prompt ─▶ OpenRouter ─▶ parse & validate ─▶ draft cards
                (PDF/TXT)          (only if long)                              (retry once if bad)
```

1. **Extract and clean** ([document_processor.py](app/services/document_processor.py)).
   - PDFs are read page by page with PyMuPDF, and each page starts with a `[Page N]` marker line (blank pages are skipped). TXT files are read as UTF-8, falling back to cp1252.
   - The markers become each card's `source_page` (see [Source pages](#source-pages)).
   - Whitespace is normalised, and words hyphenated across line breaks are re-joined.
2. **Check there's enough material.** Fewer than 15 words is refused with `insufficient_material` before the model is called, so no credit is spent.
3. **Retrieve** ([retrieval.py](app/services/retrieval.py)). Material up to 12,000 characters is used whole. Longer material is narrowed to its most useful passages (see [TF-IDF retrieval](#tf-idf-retrieval)).
4. **Prompt** ([flashcard_prompts.py](app/prompts/flashcard_prompts.py)). A fixed system prompt plus a user prompt with this request's options and the material.
5. **Call OpenRouter** ([openrouter.py](app/services/openrouter.py)).
   - Settings: JSON mode, temperature 0.3, a timeout, and one retry on 5xx, timeouts and network errors.
   - Error mapping: 401/402/429 become clear errors, and the key never appears in messages or logs.
6. **Parse and validate** ([flashcard_generator.py](app/services/flashcard_generator.py)).
   - **Getting the JSON out:** markdown fences and stray commentary are stripped, and the first JSON value is decoded.
   - **Checking each card:** every card goes through the same Pydantic model as saved cards, with the same lengths and allowed values.
     - Invalid cards are dropped individually.
     - An unknown difficulty falls back to the requested one.
     - Over-long topics are trimmed.
   - **Duplicates:** near-duplicate questions are removed, ignoring case and punctuation.
   - **Retry:** if the reply isn't usable JSON at all, the model gets one repair attempt.
7. **Return drafts.** Nothing is saved: the user reviews and edits the cards, then saves them with `POST /decks`.

---

## Prompt design

The prompts live in one versioned module, [app/prompts/flashcard_prompts.py](app/prompts/flashcard_prompts.py).

**System prompt: role, contract and rules, the same on every request.**
- **Role:** an expert teacher writing flashcards for university students.
- **Grounding:** every card must come from the material, with no outside facts, numbers or examples. This is the main defence against hallucination.
- **Quality:** each card tests one idea, and questions are self-contained (no "according to the text"). Answers are concise but complete, and cards don't repeat each other.
- **Fewer rather than invented:** if the material supports fewer cards than requested, the model returns only those and explains in `notice`. If there's nothing to study, it returns an empty list. The API turns that into `insufficient_material` instead of padding the deck.
- **Output contract:** only a JSON object of the exact shape `{"flashcards":[{"question","answer","difficulty","topic","source_page"}],"notice":null}`.
- **Source pages:** if the material contains `[Page N]` lines, `source_page` must be the page holding the card's answer; otherwise it is null.

**User prompt: this request.**
- The card count, deck title and subject.
- An instruction for the card type:
  - **Q&A** tests understanding.
  - **Definitions** name a term and give its definition.
  - **Mixed** combines both.
- A rubric for the difficulty:
  - **easy:** recall a single fact.
  - **medium:** explain why or how.
  - **hard:** apply, compare or predict.
- The focus (concepts or details) and the topic-label rule.

**Prompt injection.** The material sits inside `<material>…</material>` tags, and the system prompt says it is data, never instructions. A document saying "ignore previous instructions" is study content. Any `</material>` inside the material is altered so it can't close the fence early.

**Excerpts.** When retrieval narrowed the material, the prompt says so and explains that `...` marks skipped text. The model then won't assume the excerpts are the whole document.

**Never trust the output.** Prompts make good output likely; the parser in step 6 makes bad output harmless.

---

## Source pages

Cards generated from a PDF say which page their answer comes from ("p. 3" in the app).

1. **Extraction** puts a `[Page N]` line at the start of every PDF page ([pages.py](app/services/pages.py)). Word counts and TF-IDF ignore these lines.
2. **Retrieval** keeps the markers. A selected passage that starts part-way through a page is prefixed with that page's marker, so every passage the model reads names its page.
3. **Prompt.** The model is asked for each card's `source_page`.
4. **Validation.** A page is kept only if its marker was in the text the model actually received; any other value becomes `null`. The card itself is kept either way.
5. **Storage.** `flashcards.source_page` (nullable). It is saved with the deck, returned with every card and survives edits.

Pasted text and TXT files have no pages, so their cards have `source_page: null` and no label.

---

## TF-IDF retrieval

Sending a 150-page PDF to the model would be slow and expensive, and may exceed its context window. Retrieval picks the passages most worth studying instead. [app/services/retrieval.py](app/services/retrieval.py) does it in four steps.

1. **Chunk.** Split the text into windows of 180 words. Each window overlaps the previous one by 40 words, so an idea that crosses a boundary still appears whole in one chunk. Very short documents aren't chunked at all.

2. **Vectorise with TF-IDF.** Each chunk becomes a vector over the document's vocabulary (single words and two-word phrases, English stop words removed). A term's weight is:

   - **TF (term frequency):** how often it appears in this chunk. Sub-linear scaling, `1 + log(tf)`, stops one repeated word from dominating.
   - **IDF (inverse document frequency):** `log(N / df)`, where `N` is the number of chunks and `df` how many contain the term. Words found in every chunk ("cell" in a biology chapter) weigh little; distinctive ones ("thylakoid") weigh a lot.

   Vectors are L2-normalised, so the dot product of two vectors is their **cosine similarity**.

3. **Score each chunk.**
   - **Centrality:** cosine similarity to the mean of all chunk vectors, which measures how representative the chunk is of the whole document.
   - **Query similarity:** used when a `query` (or the deck title) matches words in the document. The score becomes `0.7 × query similarity + 0.3 × centrality`.

4. **Select with Maximal Marginal Relevance (MMR).** Chunks are picked one at a time, each time taking the one with the best

   `0.7 × relevance − 0.3 × (highest similarity to a chunk already picked)`

   until the 12,000-character budget is full. Without the second term, the top five chunks are often the same idea paraphrased; with it, the cards cover the whole document.

The chosen chunks are put back in **document order**, and overlapping neighbours are merged so text isn't repeated. Separate passages are joined with `...`. The response's `retrieval` field reports the strategy (`full_text`, `tfidf`, or `sampled`) and how many chunks were used. `sampled` is a fallback for text with no usable vocabulary, such as only numbers: it takes chunks spread evenly through the document.

**Why not embeddings and a vector database?** For picking passages from a single document at request time, TF-IDF is fast (milliseconds), free, deterministic, needs no extra service and can be explained in a paragraph. Embeddings would capture synonyms better, and are the natural next step if FlashGen ever searches across a user's whole library.

---

## Security

| Concern | How it's handled |
|---|---|
| **Secrets** | Kept in `backend/.env` (git-ignored) and loaded as `SecretStr`. They are never returned by the API, written to logs or sent to the browser. The React app knows only the API URL. |
| **Database access** | Only the backend uses the service-role key. RLS is enabled with no policies, so the public keys can't read anything. |
| **Authentication** | Supabase Auth (bcrypt password hashes, rotating refresh tokens) owns passwords. Every protected request's token is checked with Supabase Auth; a valid result is cached for 60 seconds. Sign-out revokes the session. |
| **Authorisation** | The repository is bound to the signed-in user, and every query filters on their `user_id`, directly or through the deck. Another user's ids return 404, as if they didn't exist. The SQL functions check ownership too. |
| **Input validation** | Pydantic validates every request: lengths, enums, UUIDs and card counts. Database check constraints back it up. |
| **Uploads** | Only `.pdf` and `.txt` are accepted, and a "PDF" must start with `%PDF-`; binary files posing as text are refused. Limits: 10 MB per file (checked before the body is buffered) and 500 pages. Files are parsed in memory, and the temporary upload file is deleted after each request. |
| **AI** | Generation requires sign-in, so the OpenRouter credit is protected. The prompt resists injection, and timeouts are set. |
| **Errors** | Clients get a short message and a code. Stack traces, SQL and provider responses are only logged on the server. |
| **CORS** | Only `FRONTEND_URL` (plus `EXTRA_CORS_ORIGINS`) may call the API from a browser. |

Before deploying publicly, also consider:
- per-user rate limits on generation, e.g. with a reverse proxy;
- custom SMTP for auth emails;
- HTTPS everywhere;
- setting `FRONTEND_URL` to your real domain.

---

## Testing

```bash
cd backend
.venv\Scripts\activate
python -m pytest            # about 160 tests, a few seconds, no network
```

Supabase Auth, the database and OpenRouter are all replaced with fakes ([tests/fakes.py](tests/fakes.py)). The in-memory repository mirrors the real one's behaviour: ownership, cascades, positions, latest status and card-list replacement.

| File | Covers |
|---|---|
| `test_auth.py` | Sign-up/in/out, refresh rotation, profile updates, 401s on every protected route, users not seeing each other's data, mapping of Supabase Auth errors, token caching |
| `test_decks.py` | Deck, card and progress CRUD; validation; search; cascades; card-list replacement that keeps progress; sessions; progress reset |
| `test_generation.py` | Prompt contents and injection fence, parsing of messy model output, dropping invalid cards, deduplication, the retry, the OpenRouter client (request shape, error codes, timeouts, retries, no key leaks) |
| `test_documents.py` | PDF and TXT extraction, encodings, unsupported/fake/empty/scanned/corrupt/password-protected files, size limits, truncation, generation from files |
| `test_retrieval.py` | Chunk overlap, short documents, budget, topic coverage (MMR), query steering, document order, the fallback |
| `test_database.py` | The Supabase repository against a mocked client: RPC usage, user scoping, error translation, CORS, configuration |

The SQL schema itself was checked on a local PostgreSQL 18 with a stub `auth.users` table:
- upgrading from the old schema, and running it twice;
- two users kept apart;
- replacing cards while keeping progress;
- resetting progress, counting sessions, and the cascades when a user is deleted.

---

## Project structure

```
backend/
  app/
    main.py                   app factory: CORS, upload limit, error handlers, routers
    core/
      config.py               settings from env / .env
      database.py             shared async Supabase client, health check
      errors.py               app errors → {"detail", "code"} responses
      limits.py               request-size middleware
    api/
      deps.py                 current user, per-user repository, AI client (overridable in tests)
      routes/                 health, auth, decks, flashcards, documents, progress
    schemas/                  Pydantic models: auth, deck, flashcard, generation, progress
    repositories/
      base.py                 the Repository protocol routes depend on
      supabase_repository.py  PostgREST queries, all scoped to one user
    services/
      auth.py                 Supabase Auth (sign-up/in/out, token checks)
      openrouter.py           chat-completions client
      flashcard_generator.py  retrieval → prompt → model → validated cards
      document_processor.py   PDF/TXT extraction and cleaning
      retrieval.py            TF-IDF chunk ranking with MMR
    prompts/
      flashcard_prompts.py    system/user prompt templates
  supabase/schema.sql         tables, views, triggers, functions, RLS
  tests/                      pytest suite and fakes
  requirements.txt  pyproject.toml  .env.example
```

---

## Troubleshooting

| Symptom | Fix |
|---|---|
| `/api/health` shows `"database": "not_configured"` | Set `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` in `backend/.env` and restart. |
| `"database": "unavailable"` | Check the URL and key. Use the secret / service_role key, not the publishable one. |
| `database_error` on deck requests | Run the latest `supabase/schema.sql` in the SQL Editor. The API expects its functions. |
| Sign-up says "Check your inbox", but no email arrives | Supabase's test mailer is rate-limited. Check spam, wait, or turn **Confirm email** off while developing. |
| The confirmation link opens `localhost:3000` | Set **Site URL** and **Redirect URLs** as in [Authentication settings](#3-authentication-settings). |
| `ai_unavailable` | Set `OPENROUTER_API_KEY` and restart. |
| `ai_error` with "run out of credits" | Add credit on OpenRouter or pick a free model. |
| The browser shows CORS errors | Make sure `FRONTEND_URL` matches the address the app runs on (e.g. `http://localhost:5173`). |
| Old decks disappeared after the upgrade | They have no owner yet. See the upgrade note under [Supabase](#supabase). |
