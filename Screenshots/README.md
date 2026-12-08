# Screenshots

Real output from FlashGen, captured on 8 December 2026.

- **01–14:** the React app running locally against the real FastAPI backend. The flashcards shown are the **real model output** from the evaluation run (cases E1 and E2 in [docs/evaluation.md](../docs/evaluation.md)), replayed so no extra AI credit was spent. Accounts and decks were kept in memory instead of the live Supabase project, so no test data was added to production. The demo account is fictional.
- **15–16:** the backend test suite and the evaluation script.
- **17–19:** the live API on Render and the live app on Vercel.

## App

| # | Screen |
|---|---|
| [01](01-sign-in.png) | Sign-in page |
| [02](02-sign-up.png) | Creating an account |
| [03](03-dashboard-new-account.png) | Dashboard for a new account, no decks yet |
| [04](04-create-from-notes.png) | Create flashcards: lecture notes pasted, 5 cards, medium difficulty |
| [05](05-generated-cards-review.png) | The 5 generated cards, editable before saving (evaluation case E1) |
| [06](06-deck-detail.png) | Saved deck |
| [07](07-study-question.png) | Study mode: question side |
| [08](08-study-answer.png) | Study mode: answer side, with "Need practice" and "Know it" |
| [09](09-study-summary.png) | Session summary: 4 known, 1 to practise, 80% mastered |
| [10](10-upload-pdf.png) | Uploading a 3-page PDF: 3,272 characters extracted |
| [11](11-pdf-generated-cards.png) | Cards generated from the PDF (evaluation case E2) |
| [12](12-my-decks.png) | My Decks |
| [13](13-dashboard-progress.png) | Dashboard after studying: totals, progress, continue studying |
| [14](14-mobile-study.png) | Study mode on a phone |

## Tests and evaluation

| # | Output |
|---|---|
| [15](15-backend-tests-164-passed.png) | `python -m pytest`: 164 passed |
| [16](16-evaluation-run.png) | `run_evaluation.py`: every case with its HTTP status |

## Live API and app

| # | Page |
|---|---|
| [17](17-live-api-docs.png) | Interactive API docs at https://fip-project.onrender.com/docs |
| [18](18-live-api-health.png) | Health check: database connected, AI configured |
| [19](19-live-app-vercel.png) | Live app at https://fip-project-six.vercel.app |
