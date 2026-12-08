import { createId } from "@/lib/id"
import { storage } from "@/lib/storage"
import type { CardStatus, CardType, Deck, Difficulty, Flashcard, Settings } from "@/types"
import { request } from "./http"
import { ApiError, type FlashGenApi } from "./types"

/* ---------------------------------------------------------------- API shapes */

type ApiStatus = "known" | "needs_practice"

interface ApiFlashcard {
  id: string
  question: string
  answer: string
  difficulty: Difficulty
  topic: string
  source_page: number | null
  position: number | null
  status: ApiStatus | null
}

interface ApiDeck {
  id: string
  title: string
  subject: string
  difficulty: Difficulty
  card_type: CardType
  review_count: number
  session_count: number
  last_studied_at: string | null
  created_at: string
  updated_at: string
  flashcards: ApiFlashcard[]
}

interface ApiGeneration {
  flashcards: Omit<ApiFlashcard, "id" | "position" | "status">[]
  notice: string | null
}

interface ApiExtracted {
  text: string
  truncated: boolean
}

interface ApiSummary {
  total_decks: number
  total_flashcards: number
  total_reviews: number
}

/* ------------------------------------------------------------------ mapping */

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** The app calls "needs practice" `practice`; the API calls it `needs_practice`. */
const toApiStatus = (status: CardStatus): ApiStatus => (status === "practice" ? "needs_practice" : "known")
const fromApiStatus = (status: ApiStatus): CardStatus => (status === "needs_practice" ? "practice" : "known")

function toDeck(d: ApiDeck): Deck {
  const cardStatus: Record<string, CardStatus> = {}
  for (const card of d.flashcards) if (card.status) cardStatus[card.id] = fromApiStatus(card.status)
  return {
    id: d.id,
    title: d.title,
    subject: d.subject,
    difficulty: d.difficulty,
    cardType: d.card_type,
    createdAt: d.created_at,
    updatedAt: d.updated_at,
    cards: d.flashcards.map(({ id, question, answer, difficulty, topic, source_page }) => ({
      id,
      question,
      answer,
      difficulty,
      topic,
      sourcePage: source_page,
    })),
    progress: {
      cardStatus,
      reviews: d.review_count,
      sessions: d.session_count,
      lastStudiedAt: d.last_studied_at,
    },
  }
}

const cardBody = ({ question, answer, difficulty, topic, sourcePage }: Flashcard) => ({
  question,
  answer,
  difficulty,
  topic,
  source_page: sourcePage ?? null,
})

/* ------------------------------------------------------- local preferences */

const SETTINGS_KEY = "settings"

export const DEFAULT_SETTINGS: Settings = {
  appearance: { theme: "light", reduceMotion: false },
  defaults: { difficulty: "medium", count: 10, cardType: "mixed" },
  ai: { focus: "balanced", includeTopics: true, shuffleStudy: false },
}

function readSettings(): Settings {
  const stored = storage.read<Partial<Settings>>(SETTINGS_KEY, {})
  return {
    appearance: { ...DEFAULT_SETTINGS.appearance, ...stored.appearance },
    defaults: { ...DEFAULT_SETTINGS.defaults, ...stored.defaults },
    ai: { ...DEFAULT_SETTINGS.ai, ...stored.ai },
  }
}

/* ---------------------------------------------------------------------- API */

async function getDeck(id: string): Promise<Deck> {
  return toDeck(await request<ApiDeck>(`/api/decks/${id}`))
}

export const flashgenApi: FlashGenApi = {
  decks: {
    async list() {
      return (await request<ApiDeck[]>("/api/decks?include_cards=true")).map(toDeck)
    },

    async get(id) {
      if (!UUID.test(id)) return null
      try {
        return await getDeck(id)
      } catch (error) {
        if (error instanceof ApiError && error.code === "not_found") return null
        throw error
      }
    },

    async create(input) {
      if (!input.cards.length) throw new ApiError("invalid_input", "A deck needs at least one flashcard.")
      const deck = await request<ApiDeck>("/api/decks", {
        method: "POST",
        json: {
          title: input.title,
          subject: input.subject,
          difficulty: input.difficulty,
          card_type: input.cardType,
          flashcards: input.cards.map(cardBody),
        },
      })
      return toDeck(deck)
    },

    async update(id, patch) {
      const deck = await request<ApiDeck>(`/api/decks/${id}`, {
        method: "PUT",
        json: {
          ...(patch.title !== undefined && { title: patch.title }),
          ...(patch.subject !== undefined && { subject: patch.subject }),
          // The full, ordered card list. Cards created in the editor have local
          // ids; sending them without one adds them as new cards.
          ...(patch.cards && {
            flashcards: patch.cards.map((c) => ({ ...cardBody(c), ...(UUID.test(c.id) && { id: c.id }) })),
          }),
        },
      })
      return toDeck(deck)
    },

    async remove(id) {
      await request<void>(`/api/decks/${id}`, { method: "DELETE" })
    },

    async recordReview(deckId, cardId, status) {
      await request("/api/progress", { method: "POST", json: { flashcard_id: cardId, status: toApiStatus(status) } })
      return getDeck(deckId)
    },

    async completeSession(deckId) {
      return toDeck(await request<ApiDeck>(`/api/decks/${deckId}/sessions`, { method: "POST" }))
    },

    async resetProgress(deckId) {
      await request<void>(`/api/progress/${deckId}`, { method: "DELETE" })
      return getDeck(deckId)
    },
  },

  generation: {
    async generate(req, signal) {
      if (!req.text.trim()) {
        throw new ApiError("invalid_input", "Add some learning material to generate flashcards from.")
      }
      const result = await request<ApiGeneration>("/api/flashcards/generate", {
        method: "POST",
        signal,
        json: {
          text: req.text,
          title: req.title,
          subject: req.subject,
          count: req.count,
          difficulty: req.difficulty,
          card_type: req.cardType,
          focus: req.focus,
          include_topics: req.includeTopics,
        },
      })
      return {
        // Drafts get local ids until the deck is saved.
        cards: result.flashcards.map(({ source_page, ...c }) => ({ ...c, sourcePage: source_page, id: createId("card") })),
        notice: result.notice ?? undefined,
      }
    },

    async extractText(file) {
      const form = new FormData()
      form.append("file", file)
      const result = await request<ApiExtracted>("/api/documents/extract", { method: "POST", form })
      return { text: result.text, partial: false, truncated: result.truncated }
    },
  },

  settings: {
    async get() {
      return readSettings()
    },
    async update(next) {
      storage.write(SETTINGS_KEY, next)
      return next
    },
  },

  stats: {
    async get() {
      const s = await request<ApiSummary>("/api/progress/summary")
      return { totalDecks: s.total_decks, totalCards: s.total_flashcards, cardsReviewed: s.total_reviews }
    },
  },

  async reset() {
    storage.remove(SETTINGS_KEY)
  },
}
