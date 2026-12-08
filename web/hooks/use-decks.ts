import { createContext, useContext } from "react"
import type { CardStatus, Deck, DeckUpdate, NewDeckInput, UsageStats } from "@/types"

export type LoadStatus = "loading" | "ready" | "error"

export interface DecksContextValue {
  decks: Deck[]
  status: LoadStatus
  error: string | null
  stats: UsageStats
  reload(): Promise<void>
  createDeck(input: NewDeckInput): Promise<Deck>
  updateDeck(id: string, patch: DeckUpdate): Promise<Deck>
  deleteDeck(id: string): Promise<void>
  recordReview(deckId: string, cardId: string, status: CardStatus): Promise<void>
  completeSession(deckId: string): Promise<void>
  resetProgress(deckId: string): Promise<void>
}

export const DecksContext = createContext<DecksContextValue | null>(null)

export function useDecks() {
  const ctx = useContext(DecksContext)
  if (!ctx) throw new Error("useDecks must be used within <DecksProvider>")
  return ctx
}

export function useDeck(id: string | undefined) {
  const { decks, status } = useDecks()
  return { deck: decks.find((d) => d.id === id) ?? null, status }
}
