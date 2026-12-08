export type Difficulty = "easy" | "medium" | "hard"
export type CardType = "qa" | "definitions" | "mixed"
export type CardCount = 5 | 10 | 15 | 20
export type CardStatus = "known" | "practice"

export interface Flashcard {
  id: string
  question: string
  answer: string
  difficulty: Difficulty
  topic: string
  /** PDF page the answer comes from; absent for pasted text and TXT files. */
  sourcePage?: number | null
}

/** A flashcard before it has been persisted as part of a deck. */
export type DraftFlashcard = Flashcard

export interface DeckProgress {
  /** Latest self-assessment per card id. */
  cardStatus: Record<string, CardStatus>
  /** Total number of card reviews recorded for this deck. */
  reviews: number
  sessions: number
  lastStudiedAt: string | null
}

export interface Deck {
  id: string
  title: string
  subject: string
  cards: Flashcard[]
  difficulty: Difficulty
  cardType: CardType
  createdAt: string
  updatedAt: string
  progress: DeckProgress
}

export interface NewDeckInput {
  title: string
  subject: string
  cards: Flashcard[]
  difficulty: Difficulty
  cardType: CardType
}

export type DeckUpdate = Partial<Pick<Deck, "title" | "subject" | "cards">>

export interface GenerationRequest {
  title: string
  subject: string
  text: string
  count: CardCount
  difficulty: Difficulty
  cardType: CardType
  focus: GenerationFocus
  includeTopics: boolean
}

export interface GenerationResult {
  cards: Flashcard[]
  /** Set when the material only supported fewer cards than requested. */
  notice?: string
}

export type GenerationFocus = "balanced" | "concepts" | "details"
export type ThemePreference = "light" | "dark" | "system"

/** The signed-in account (a Supabase Auth user, via the FlashGen API). */
export interface User {
  id: string
  email: string
  name: string
  institution: string
}

/** Preferences kept in this browser. The profile lives on the account (see User). */
export interface Settings {
  appearance: {
    theme: ThemePreference
    reduceMotion: boolean
  }
  defaults: {
    difficulty: Difficulty
    count: CardCount
    cardType: CardType
  }
  ai: {
    focus: GenerationFocus
    includeTopics: boolean
    shuffleStudy: boolean
  }
}

export interface UsageStats {
  totalDecks: number
  totalCards: number
  cardsReviewed: number
}

export interface ExtractedFile {
  text: string
  /** True when text could not be read from the file. */
  partial: boolean
  /** True when the document was longer than the material limit and was cut short. */
  truncated?: boolean
}
