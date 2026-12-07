import { Link } from "react-router-dom"
import { ArrowRight, GraduationCap, Plus, Target } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { DeckProgress } from "@/components/decks/deck-progress"
import { EmptyState } from "@/components/shared/empty-state"
import { Kbd } from "@/components/shared/kbd"
import { PageHeader } from "@/components/shared/page-header"
import { useDecks } from "@/hooks/use-decks"
import { deckProgress, formatRelative, pluralize } from "@/lib/format"
import type { Deck } from "@/types"
import { LoadError } from "./load-error"

/** Rank decks by how much they need attention: practice cards first, then unseen cards. */
function priority(deck: Deck) {
  const p = deckProgress(deck)
  return p.practice * 2 + p.unseen
}

function SuggestedDeck({ deck }: { deck: Deck }) {
  const p = deckProgress(deck)
  const reason =
    p.practice > 0
      ? `${pluralize(p.practice, "card")} marked for practice`
      : p.unseen > 0
        ? `${pluralize(p.unseen, "card")} you haven't studied yet`
        : "Everything mastered — a quick refresher keeps it that way"

  return (
    <section className="relative overflow-hidden rounded-2xl border bg-card p-6 shadow-sm sm:p-8" aria-labelledby="suggested-heading">
      <p className="flex items-center gap-1.5 text-[13px] font-medium text-primary">
        <Target className="size-3.5" /> Suggested for you
      </p>
      <h2 id="suggested-heading" className="mt-3 text-xl font-semibold tracking-[-0.02em] sm:text-2xl">
        {deck.title}
      </h2>
      <p className="mt-1.5 text-sm text-muted-foreground">
        {deck.subject} · {reason}
      </p>
      <DeckProgress deck={deck} className="mt-6 max-w-md" />
      <div className="mt-6 flex flex-wrap gap-2">
        <Button asChild size="lg">
          <Link to={`/study/${deck.id}`}>
            <GraduationCap data-icon="inline-start" /> Start session
          </Link>
        </Button>
        {p.practice > 0 && (
          <Button asChild size="lg" variant="outline">
            <Link to={`/study/${deck.id}?mode=practice`}>Practise {pluralize(p.practice, "missed card")}</Link>
          </Button>
        )}
      </div>
    </section>
  )
}

export function StudyPage() {
  const { decks, status, error, reload } = useDecks()
  const ranked = [...decks].sort((a, b) => priority(b) - priority(a))
  const suggested = ranked[0]

  return (
    <>
      <PageHeader
        title="Study mode"
        description="Pick a deck and work through it card by card. Mark what you know, and FlashGen tracks the rest."
      />

      {status === "error" ? (
        <LoadError message={error} onRetry={reload} />
      ) : status === "loading" ? (
        <div className="flex flex-col gap-6" aria-busy="true">
          <Skeleton className="h-56 w-full rounded-2xl" />
          <Skeleton className="h-40 w-full rounded-2xl" />
        </div>
      ) : !decks.length ? (
        <EmptyState
          icon={GraduationCap}
          title="Nothing to study yet"
          description="Create a deck from your notes first, then come back here to study it."
          actions={
            <Button asChild>
              <Link to="/create">
                <Plus data-icon="inline-start" /> Create a deck
              </Link>
            </Button>
          }
        />
      ) : (
        <div className="flex flex-col gap-10">
          <SuggestedDeck deck={suggested} />

          {decks.length > 1 && (
            <section aria-labelledby="all-decks-heading">
              <h2 id="all-decks-heading" className="mb-4 text-[15px] font-semibold tracking-[-0.01em]">
                All decks
              </h2>
              <ul className="divide-y overflow-hidden rounded-2xl border bg-card shadow-sm">
                {ranked.slice(1).map((deck) => (
                  <li key={deck.id} className="group relative flex flex-col gap-3 px-4 py-4 transition-colors hover:bg-accent/50 sm:flex-row sm:items-center sm:gap-6 sm:px-5">
                    <div className="min-w-0 flex-1">
                      <Link
                        to={`/study/${deck.id}`}
                        className="block truncate text-sm font-medium outline-none after:absolute after:inset-0 focus-visible:after:ring-3 focus-visible:after:ring-ring/25"
                      >
                        {deck.title}
                      </Link>
                      <p className="mt-0.5 truncate text-[13px] text-muted-foreground">
                        {deck.subject} · {pluralize(deck.cards.length, "card")} · {formatRelative(deck.progress.lastStudiedAt)}
                      </p>
                    </div>
                    <DeckProgress deck={deck} className="sm:w-60" />
                    <ArrowRight className="hidden size-4 text-muted-foreground transition-transform duration-200 group-hover:translate-x-0.5 sm:block" />
                  </li>
                ))}
              </ul>
            </section>
          )}

          <p className="hidden items-center justify-center gap-1.5 text-xs text-muted-foreground sm:flex">
            In a session: <Kbd>Space</Kbd> flips · <Kbd>←</Kbd> <Kbd>→</Kbd> navigate · <Kbd>1</Kbd> <Kbd>2</Kbd> rate a card
          </p>
        </div>
      )}
    </>
  )
}
