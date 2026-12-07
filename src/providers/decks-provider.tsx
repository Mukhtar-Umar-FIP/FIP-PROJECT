import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react"
import { api } from "@/services"
import type { CardStatus, Deck, DeckUpdate, NewDeckInput } from "@/types"
import { DecksContext, type DecksContextValue, type LoadStatus } from "@/hooks/use-decks"

function message(error: unknown, fallback: string) {
  return error instanceof Error && error.message ? error.message : fallback
}

export function DecksProvider({ children }: { children: ReactNode }) {
  const [decks, setDecks] = useState<Deck[]>([])
  const [status, setStatus] = useState<LoadStatus>("loading")
  const [error, setError] = useState<string | null>(null)
  const [cardsReviewed, setCardsReviewed] = useState(0)

  const syncStats = useCallback(async () => {
    const s = await api.stats.get()
    setCardsReviewed(s.cardsReviewed)
  }, [])

  const reload = useCallback(async () => {
    setStatus("loading")
    setError(null)
    try {
      const [list] = await Promise.all([api.decks.list(), syncStats()])
      setDecks(list)
      setStatus("ready")
    } catch (e) {
      setError(message(e, "We couldn't load your decks."))
      setStatus("error")
    }
  }, [syncStats])

  useEffect(() => {
    void reload()
  }, [reload])

  const replace = useCallback((deck: Deck) => {
    setDecks((prev) => prev.map((d) => (d.id === deck.id ? deck : d)))
  }, [])

  const createDeck = useCallback(async (input: NewDeckInput) => {
    const deck = await api.decks.create(input)
    setDecks((prev) => [deck, ...prev])
    return deck
  }, [])

  const updateDeck = useCallback(
    async (id: string, patch: DeckUpdate) => {
      const deck = await api.decks.update(id, patch)
      replace(deck)
      return deck
    },
    [replace],
  )

  const deleteDeck = useCallback(
    async (id: string) => {
      // Optimistic: remove immediately, restore on failure.
      let snapshot: Deck[] = []
      setDecks((prev) => {
        snapshot = prev
        return prev.filter((d) => d.id !== id)
      })
      try {
        await api.decks.remove(id)
      } catch (e) {
        setDecks(snapshot)
        throw e
      }
    },
    [],
  )

  const recordReview = useCallback(
    async (deckId: string, cardId: string, cardStatus: CardStatus) => {
      const deck = await api.decks.recordReview(deckId, cardId, cardStatus)
      replace(deck)
      setCardsReviewed((n) => n + 1)
    },
    [replace],
  )

  const completeSession = useCallback(
    async (deckId: string) => {
      replace(await api.decks.completeSession(deckId))
    },
    [replace],
  )

  const resetProgress = useCallback(
    async (deckId: string) => {
      replace(await api.decks.resetProgress(deckId))
    },
    [replace],
  )

  const value = useMemo<DecksContextValue>(
    () => ({
      decks,
      status,
      error,
      stats: {
        totalDecks: decks.length,
        totalCards: decks.reduce((sum, d) => sum + d.cards.length, 0),
        cardsReviewed,
      },
      reload,
      createDeck,
      updateDeck,
      deleteDeck,
      recordReview,
      completeSession,
      resetProgress,
    }),
    [decks, status, error, cardsReviewed, reload, createDeck, updateDeck, deleteDeck, recordReview, completeSession, resetProgress],
  )

  return <DecksContext.Provider value={value}>{children}</DecksContext.Provider>
}
