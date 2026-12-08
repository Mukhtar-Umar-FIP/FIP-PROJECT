# FlashGen

**AI flashcards from your own lecture notes.** Paste notes or upload a PDF; FlashGen picks out the key ideas, writes study cards grounded in your material, and tracks what you know as you study.

| | |
|---|---|
| **Live app** | https://fip-project-six.vercel.app |
| **Live API** | https://fip-project.onrender.com · [interactive docs](https://fip-project.onrender.com/docs) · [health](https://fip-project.onrender.com/api/health) |
| **Presentation (PDF)** | https://github.com/Mukhtar-Umar-FIP/FIP-PROJECT/blob/main/docs/FlashGen-presentation.pdf |
| **Evaluation** | [docs/evaluation.md](docs/evaluation.md) |
| **Workflow and data** | [docs/workflow.md](docs/workflow.md) |
| **Screenshots** | [Screenshots/](Screenshots/README.md) |

> The API runs on Render's free plan and sleeps after 15 minutes idle, so the first request after a quiet spell can take 30–60 seconds.

![Generated flashcards ready for review](Screenshots/05-generated-cards-review.png)

---

## Contents

- [The problem](#the-problem)
- [The solution](#the-solution)
- [Features](#features)
- [Architecture](#architecture)
- [Tech stack](#tech-stack)
- [How generation works](#how-generation-works)
- [Evaluation summary](#evaluation-summary)
- [Safeguards](#safeguards)
- [Setup](#setup)
- [Project structure](#project-structure)
- [Limitations and next steps](#limitations-and-next-steps)
- [Project deliverables](#project-deliverables)

---

## The problem

Active recall (testing yourself) is one of the most effective ways to study, and flashcards are the simplest way to do it. But writing good flashcards by hand is slow, so most students skip it and re-read their notes instead.

General-purpose chatbots can write flashcards, but:
- they mix in facts that aren't in the course material;
- the cards have to be copied out by hand;
- long PDFs don't fit in one prompt;
- nothing tracks what the student actually knows.

## The solution

FlashGen turns a student's own material into a study deck in seconds, and keeps the student in control:

1. **Bring your material.** Paste notes or upload a PDF or TXT file of up to 10 MB.
2. **Generate.** Choose the number of cards, difficulty and card type. For long documents, TF-IDF retrieval picks the most representative passages. A language model then writes cards **grounded only in that material**.
3. **Review.** Every card is a draft: edit, delete or add cards before saving.
4. **Study.** Flip cards, mark each "Know it" or "Need practice", and see mastery per deck and overall.

## Features

- Notes, PDF and TXT input, with clear errors for scans, password-protected PDFs, oversized or unsupported files.
- **Source-page references:** every card made from a PDF shows the page its answer comes from ("p. 3"), so you can check it against your notes.
- Card count (5–20 in the app, up to 30 through the API), difficulty (easy, medium, hard), type (Q&A, definitions, mixed) and focus.
- Review and edit before saving; edit or regenerate decks later.
- Study mode with a 3D card flip, keyboard shortcuts and a session summary, plus practice of missed cards.
- Dashboard with totals, recent decks, mastery bars and "continue studying".
- Accounts: sign up with email confirmation, sign in, sign out, profile, sessions that renew automatically. Each user sees only their own decks.
- Responsive layout for phone and desktop, and light and dark themes.

## Architecture

```mermaid
flowchart LR
    U([Student]) --> FE["React app (Vercel)"]
    FE -- "HTTPS, Bearer token" --> API["FastAPI (Render)"]
    API --> AUTH[(Supabase Auth)]
    API --> DB[(Supabase Postgres)]
    API -- "selected text + prompt" --> LLM["OpenRouter: gpt-4o-mini"]
```

- **Frontend** ([web/](web/)): a React single-page app. It only knows the API's URL and holds no keys.
- **Backend** ([backend/](backend/README.md)): a FastAPI service that does the extraction, retrieval, prompting and validation, plus authentication and storage. Every secret lives here.
- **Supabase:** handles accounts (Supabase Auth) and stores decks, cards and study progress in Postgres, with row-level security.
- **OpenRouter:** provides the language model, called only from the backend.

## Tech stack

| Layer | Technology |
|---|---|
| Frontend | React 19, TypeScript, Vite, Tailwind CSS v4, shadcn/ui (Radix), Motion, React Router, React Hook Form + Zod, Sonner |
| Backend | Python 3.13, FastAPI, Pydantic, httpx, Uvicorn |
| AI | OpenRouter (`openai/gpt-4o-mini`), JSON mode, versioned prompts |
| Documents and retrieval | PyMuPDF for PDF text, scikit-learn TF-IDF with Maximal Marginal Relevance |
| Data and auth | Supabase Postgres (SQL functions, RLS), Supabase Auth |
| Testing | Pytest (177 tests), HTTPX test client, Playwright end-to-end checks |
| Hosting | Vercel (frontend), Render (backend), Supabase (database) |

No LangChain and no vector database: one document at a time doesn't need them. See [Why not embeddings?](backend/README.md#tf-idf-retrieval).

## How generation works

```
notes / PDF / TXT → extract & clean → enough text? → TF-IDF (if long) → prompt → OpenRouter → validate → draft cards
```

1. **Extract and clean.** PyMuPDF reads PDFs page by page. Whitespace is normalised, and words hyphenated across line breaks are re-joined.
2. **Refuse tiny input.** Material under 15 words is refused before any AI call.
3. **Retrieve.** Text over 12,000 characters is split into overlapping 180-word chunks. These are scored with TF-IDF (how central each one is, and how well it matches the deck title), and a diverse set is picked with MMR.
4. **Prompt.** A versioned system prompt requires cards grounded only in the material and fewer cards rather than invented ones. The material is fenced as data, which defends against prompt injection.
5. **Validate.** The JSON is parsed defensively and every card is checked against the database schema. Duplicates are removed, and an unusable reply gets one repair attempt.

Step-by-step diagrams, data cleaning and assumptions are in **[docs/workflow.md](docs/workflow.md)**. Prompt design and TF-IDF maths are in [backend/README.md](backend/README.md#prompt-design).

## Evaluation summary

The [evaluation](docs/evaluation.md) ran 14 cases through the real app. Supabase was replaced by in-memory stand-ins, so nothing was written to the live project, and only 5 AI calls were needed.

| Area | Result |
|---|---|
| Cards from lecture notes and a PDF (E1, E2) | ✅ 10/10 cards grounded and correct |
| Prompt-injection attack inside notes (E4) | ✅ attack ignored; ⚠️ one answer put two events in the wrong order |
| Input that isn't study material (E3) | ❌ produced cards about a chat message instead of declining |
| Safeguards: tiny input, too many cards, wrong file type, fake PDF, oversized file, no sign-in, another user's deck (S1–S7) | ✅ 7/7 rejected correctly, before any AI call |
| PDF extraction and TF-IDF selection (X1, R1) | ✅ |
| Source-page references from a 3-page PDF (P1) | ✅ 3/3 cards cited the correct page |
| Automated tests | ✅ 177 passed |

Sample inputs are in [docs/evaluation/samples/](docs/evaluation/samples/), raw outputs in [results.json](docs/evaluation/results/results.json), and the script is [run_evaluation.py](docs/evaluation/run_evaluation.py).

## Safeguards

- **Secrets stay on the server.** The OpenRouter and Supabase service-role keys are only in the backend's environment. They never reach git, the browser or API responses.
- **Sign-in is required** for generation and all data, so AI credit can't be used anonymously.
- **Per-user isolation.** Every query is filtered to the signed-in user, and another user's deck returns 404. Row-level security blocks the public database keys.
- **Upload limits.** Only PDF and TXT (signature checked), 10 MB, 500 pages, 200,000 characters.
- **Cost control.** Invalid or tiny inputs never reach the model; at most 30 cards per request; long documents are trimmed by retrieval.
- **Prompt-injection defence and output validation.** Material is fenced as data, and the model's output is never trusted unchecked.
- **Human review.** Generated cards are drafts until the student saves them.
- **Safe errors.** Clients get a message and a code, never stack traces or provider details.

## Setup

**Requirements:** Node.js 20+, Python 3.12+, a Supabase project and an OpenRouter API key.

### 1. Backend

```bash
cd backend
python -m venv .venv
.venv\Scripts\activate          # Windows   (macOS/Linux: source .venv/bin/activate)
pip install -r requirements.txt
cp .env.example .env            # then fill in SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, OPENROUTER_API_KEY
```

Run [backend/supabase/schema.sql](backend/supabase/schema.sql) once in the Supabase SQL editor, then:

```bash
uvicorn app.main:app --reload --port 8000    # API docs at http://localhost:8000/docs
python -m pytest                             # 177 tests, no keys needed
```

Full details, including Supabase auth settings, configuration and every endpoint, are in **[backend/README.md](backend/README.md)**.

### 2. Frontend

From the repository root:

```bash
npm install
cp .env.example .env.local      # VITE_API_URL=http://localhost:8000
npm run dev                     # http://localhost:5173
npm run build                   # type-check and production build
```

The app's only setting is `VITE_API_URL`; it holds no Supabase or OpenRouter keys.

### 3. Deployment

| Part | Host | Config |
|---|---|---|
| Frontend | Vercel (Vite preset) | [vercel.json](vercel.json): SPA rewrite and security headers. Set `VITE_API_URL` to the API URL. |
| Backend | Render | [render.yaml](render.yaml) Blueprint. Set `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `OPENROUTER_API_KEY`, and `FRONTEND_URL` (the Vercel URL, for CORS and email links). |
| Database | Supabase | [schema.sql](backend/supabase/schema.sql). Set the Auth Site URL to the Vercel URL. |

## Project structure

```
├── web/                    React app
│   ├── services/           the only code that talks to the API (auth, session refresh, typed client)
│   ├── pages/              sign in/up, dashboard, create, decks, deck detail, study, settings
│   ├── components/         UI, layout, create flow, decks, study, dashboard
│   └── providers/, hooks/, types/
├── backend/                FastAPI service (see backend/README.md)
│   ├── app/api/            routes and dependencies (auth, decks, flashcards, documents, progress, health)
│   ├── app/services/       document processing, TF-IDF retrieval, OpenRouter client, generator, auth
│   ├── app/prompts/        versioned prompts
│   ├── app/repositories/   Supabase data access, scoped per user
│   ├── supabase/schema.sql tables, functions, row-level security
│   └── tests/              177 pytest tests
├── docs/
│   ├── workflow.md         pipeline, data source, cleaning, assumptions
│   ├── evaluation.md       sample prompts, expected vs actual, limitations, safeguards
│   ├── evaluation/         sample material, evaluation script, raw results
│   └── FlashGen-presentation.pdf
├── Screenshots/            real outputs of the app, API and tests
├── vercel.json, render.yaml
└── README.md
```

### Frontend notes

- **Data flow:** components never call `fetch` directly. They use `api` / `authApi` from `web/services`, which map the API's snake_case JSON to the app's types (for example, the API's `needs_practice` is the app's `practice`).
- **Sessions:** tokens are kept in `localStorage` and refreshed shortly before they expire. A session that can't be renewed sends you to sign-in, and you return to the page you were on afterwards.
- **Where data lives:** decks, cards and progress are stored per account by the backend. Display preferences (theme, defaults) stay in the browser.
- **Study-mode keyboard:** `Space`/`Enter` flip · `←`/`→` navigate · `1` need practice · `2` know it · `Esc` exit · `?` shortcuts.

## Limitations and next steps

**Limitations:**
- **Generated cards can still be wrong.** The model can reorder facts or produce cards from text that isn't study material, so review before saving matters.
- **No OCR.** Scanned PDFs aren't supported.
- **English-oriented retrieval.**
- **Free tiers.** The API sleeps when idle, and the database pauses after a week of inactivity.

**Possible next steps:**
- spaced repetition;
- a "practise only missed cards" deck view;
- a relevance check before generation (the fix for E3);
- per-user daily generation limits;
- password reset;
- OCR for scanned notes.

## Project deliverables

| Requirement | Where |
|---|---|
| Working live app and hosted API | [Live app](https://fip-project-six.vercel.app) · [API docs](https://fip-project.onrender.com/docs) |
| Source code and README | This repository and this file; backend details in [backend/README.md](backend/README.md) |
| Screenshots of real outputs and tests | [Screenshots/](Screenshots/README.md) |
| Documented workflow | [docs/workflow.md](docs/workflow.md) |
| Data source, cleaning and assumptions | [docs/workflow.md § 2](docs/workflow.md#2-data-source-cleaning-and-assumptions) |
| Evaluation: sample prompts, expected vs actual, limitations, safeguards | [docs/evaluation.md](docs/evaluation.md) |
| Presentation PDF | https://github.com/Mukhtar-Umar-FIP/FIP-PROJECT/blob/main/docs/FlashGen-presentation.pdf |
