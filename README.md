# FlashGen

FlashGen turns lecture notes into study flashcards. This folder is the React app. The API it talks to (FastAPI, Supabase and OpenRouter) is in [backend/](backend/README.md).

## Run it

Start the backend first (see [backend/README.md](backend/README.md)), then:

```bash
npm install
npm run dev      # http://localhost:5173
npm run build    # type-check and production build
```

The app calls the API at `VITE_API_URL` (default `http://localhost:8000`; see `.env.example`). That URL is its only setting: it holds no Supabase or OpenRouter keys.

## Stack

React 19 + TypeScript + Vite, Tailwind CSS v4, shadcn/ui (Radix), Motion, React Router (data router), React Hook Form + Zod, Sonner, Lucide.

## Structure

```
web/
  services/            ← the only layer that talks to the backend
    types.ts           FlashGenApi / AuthApi interfaces + ApiError
    index.ts           exports `api` and `authApi`
    flashgen-api.ts    decks, generation, document text, stats (HTTP), preferences (localStorage)
    auth-api.ts        sign up / in / out, profile
    session.ts         stored tokens, automatic refresh, cross-tab sign-out
    http.ts            fetch wrapper: auth header, one retry after refresh, ApiError
  providers/           AuthProvider, DecksProvider, SettingsProvider
  hooks/               useAuth, useUser, useDecks, useDeck, useSettings
  pages/               sign in, sign up, dashboard, create, decks, deck detail, study, study session, settings
  components/
    ui/                shadcn primitives, restyled to the FlashGen tokens
    auth/              AuthLayout, RequireAuth / GuestOnly route guards
    layout/            AppShell, AppSidebar, AppHeader (mobile Sheet nav), UserMenu
    create/            FlashcardGeneratorForm, FileUpload, FlashcardEditor, GenerationProgress
    decks/             DeckCard, DeckGrid, DeckProgress, DeckActionsMenu
    study/             Flashcard (3D flip), StudyProgress, StudySummary
    dashboard/         DashboardStats
    shared/            EmptyState, ConfirmDialog, SegmentedControl, ChoiceCards, PageHeader, …
  types/               domain types (Deck, Flashcard, Settings, …)
```

## Accounts and data

Every page except sign-in and sign-up requires an account.
- **Session:** tokens from the API are kept in `localStorage` and refreshed shortly before they expire.
- **Expiry:** a session that can't be renewed sends you to sign-in, and you return to the page you were on afterwards.
- **Where things live:** decks, cards and study progress are stored per account by the backend. Display preferences (theme, defaults, AI options) stay in this browser.

Components never call `fetch` directly: they use `api` / `authApi` from `web/services`, which map the API's snake_case JSON to the app's types. For example, the API's `needs_practice` status is the app's `practice`.

## Keyboard (study mode)

`Space`/`Enter` flip · `←`/`→` navigate · `1` need practice · `2` know it · `Esc` exit · `?` shortcuts
