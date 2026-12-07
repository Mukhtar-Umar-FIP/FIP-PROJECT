import { Skeleton } from "@/components/ui/skeleton"
import type { Deck } from "@/types"
import { DeckCard, type DeckLayout } from "./deck-card"

export function DeckGrid({ decks, layout = "grid" }: { decks: Deck[]; layout?: DeckLayout }) {
  if (layout === "list") {
    return (
      <div className="divide-y overflow-hidden rounded-2xl border bg-card shadow-sm">
        {decks.map((deck) => (
          <DeckCard key={deck.id} deck={deck} layout="list" />
        ))}
      </div>
    )
  }
  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
      {decks.map((deck, i) => (
        <div
          key={deck.id}
          className="animate-in fade-in-0 slide-in-from-bottom-1 fill-mode-both duration-300 ease-[var(--ease-out)]"
          style={{ animationDelay: `${Math.min(i, 8) * 35}ms` }}
        >
          <DeckCard deck={deck} />
        </div>
      ))}
    </div>
  )
}

export function DeckGridSkeleton({ count = 6 }: { count?: number }) {
  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3" aria-busy="true" aria-label="Loading decks">
      {Array.from({ length: count }, (_, i) => (
        <div key={i} className="rounded-2xl border bg-card p-5 shadow-sm">
          <Skeleton className="h-6 w-20 rounded-md" />
          <Skeleton className="mt-4 h-5 w-3/4" />
          <Skeleton className="mt-2 h-4 w-1/2" />
          <Skeleton className="mt-8 h-1.5 w-full rounded-full" />
          <div className="mt-4 flex justify-between border-t pt-4">
            <Skeleton className="h-8 w-14" />
            <Skeleton className="h-8 w-20" />
          </div>
        </div>
      ))}
    </div>
  )
}
