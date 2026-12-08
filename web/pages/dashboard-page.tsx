import { Link } from "react-router-dom"
import { ArrowRight, ArrowUpRight, FileText, Plus, Sparkles, Wand2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { LogoMark } from "@/components/brand/logo"
import { DashboardStats } from "@/components/dashboard/dashboard-stats"
import { DeckProgress } from "@/components/decks/deck-progress"
import { EmptyState } from "@/components/shared/empty-state"
import { useDecks } from "@/hooks/use-decks"
import { useUser } from "@/hooks/use-auth"
import { deckProgress, firstName, formatDate, formatRelative, greeting, pluralize } from "@/lib/format"
import type { Deck } from "@/types"
import { LoadError } from "./load-error"

function RecentDeckRow({ deck }: { deck: Deck }) {
  return (
    <li className="group relative flex flex-col gap-3 px-4 py-4 transition-colors duration-150 hover:bg-accent/50 sm:flex-row sm:items-center sm:gap-6 sm:px-5">
      <div className="min-w-0 flex-1">
        <Link
          to={`/decks/${deck.id}`}
          className="block truncate text-sm font-medium outline-none after:absolute after:inset-0 after:rounded-[inherit] focus-visible:after:ring-3 focus-visible:after:ring-ring/25"
        >
          {deck.title}
        </Link>
        <p className="mt-0.5 flex flex-wrap items-center gap-x-1.5 text-[13px] text-muted-foreground">
          <span className="font-medium text-foreground/70">{deck.subject}</span>
          <span aria-hidden>·</span>
          <span>{pluralize(deck.cards.length, "card")}</span>
          <span aria-hidden>·</span>
          <span>{formatDate(deck.createdAt)}</span>
        </p>
      </div>
      <DeckProgress deck={deck} className="sm:w-60" />
      <ArrowUpRight
        className="hidden size-4 shrink-0 text-muted-foreground opacity-0 transition-opacity duration-150 group-hover:opacity-100 sm:block"
        aria-hidden
      />
    </li>
  )
}

function ContinueCard({ deck }: { deck: Deck }) {
  const p = deckProgress(deck)
  const remaining = p.total - p.known
  return (
    <div className="flex flex-col gap-4 rounded-2xl border bg-card p-5 shadow-sm sm:flex-row sm:items-center sm:p-6">
      <div className="min-w-0 flex-1">
        <p className="text-[13px] font-medium text-muted-foreground">Pick up where you left off</p>
        <p className="mt-1 truncate text-base font-semibold tracking-[-0.01em]">{deck.title}</p>
        <p className="mt-0.5 text-[13px] text-muted-foreground">
          {remaining > 0 ? `${pluralize(remaining, "card")} left to master` : "Every card mastered — keep it fresh"} · Last studied{" "}
          {formatRelative(deck.progress.lastStudiedAt).toLowerCase()}
        </p>
      </div>
      <Button asChild variant="outline" className="shrink-0">
        <Link to={`/study/${deck.id}`}>
          Continue studying <ArrowRight data-icon="inline-end" />
        </Link>
      </Button>
    </div>
  )
}

function FirstRun() {
  const steps = [
    { icon: FileText, title: "Add your notes", body: "Paste lecture notes or upload a PDF or TXT file." },
    { icon: Sparkles, title: "Generate a deck", body: "Choose how many cards, the difficulty and the style." },
    { icon: Wand2, title: "Review and study", body: "Edit anything, save, then study with flip cards." },
  ]
  return (
    <EmptyState
      className="py-12"
      visual={
        <div className="mb-5 flex size-14 items-center justify-center rounded-2xl border bg-card shadow-sm">
          <LogoMark className="size-7" />
        </div>
      }
      title="Create your first deck"
      description="FlashGen reads your study material and writes flashcards for you. It takes about a minute."
      actions={
        <div className="flex w-full flex-col items-center">
          <div className="flex flex-wrap justify-center gap-2">
            <Button asChild>
              <Link to="/create">
                <Plus data-icon="inline-start" /> Create a deck
              </Link>
            </Button>
            <Button asChild variant="outline">
              <Link to="/create?sample=1">Try with sample notes</Link>
            </Button>
          </div>
          <ol className="mt-10 grid w-full max-w-2xl gap-6 text-left sm:grid-cols-3">
            {steps.map((s, i) => (
              <li key={s.title} className="flex gap-3 sm:flex-col sm:gap-2">
                <span className="tabular flex size-6 shrink-0 items-center justify-center rounded-full bg-primary-soft text-xs font-semibold text-primary">
                  {i + 1}
                </span>
                <span>
                  <span className="block text-sm font-medium">{s.title}</span>
                  <span className="mt-0.5 block text-[13px] leading-relaxed text-muted-foreground">{s.body}</span>
                </span>
              </li>
            ))}
          </ol>
        </div>
      }
    />
  )
}

export function DashboardPage() {
  const { decks, status, stats, reload, error } = useDecks()
  const user = useUser()
  const loading = status === "loading"
  const recent = [...decks].sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 5)
  const lastStudied = [...decks]
    .filter((d) => d.progress.lastStudiedAt)
    .sort((a, b) => b.progress.lastStudiedAt!.localeCompare(a.progress.lastStudiedAt!))[0]

  return (
    <div className="flex flex-col gap-10">
      <header className="flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-[13px] font-medium text-muted-foreground">
            {new Intl.DateTimeFormat(undefined, { weekday: "long", month: "long", day: "numeric" }).format(new Date())}
          </p>
          <h1 className="mt-1.5 text-2xl font-semibold tracking-[-0.025em] sm:text-[28px] sm:leading-9">
            {greeting()}{user.name ? <>, {firstName(user.name)}</> : null}
          </h1>
          <p className="mt-2 max-w-lg text-[15px] leading-relaxed text-muted-foreground">
            Turn lecture notes into flashcards in seconds, then study them in focused sessions.
          </p>
        </div>
        <Button asChild size="lg" className="self-start sm:self-auto">
          <Link to="/create">
            <Plus data-icon="inline-start" /> Create New Deck
          </Link>
        </Button>
      </header>

      {status === "error" ? (
        <LoadError message={error} onRetry={reload} />
      ) : (
        <>
          <DashboardStats stats={stats} loading={loading} />

          {!loading && lastStudied && <ContinueCard deck={lastStudied} />}

          <section aria-labelledby="recent-heading">
            <div className="mb-4 flex items-center justify-between">
              <h2 id="recent-heading" className="text-[15px] font-semibold tracking-[-0.01em]">
                Recent decks
              </h2>
              {decks.length > 0 && (
                <Link
                  to="/decks"
                  className="rounded-md text-[13px] font-medium text-muted-foreground outline-none transition-colors hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/25"
                >
                  View all
                </Link>
              )}
            </div>

            {loading ? (
              <div className="divide-y rounded-2xl border bg-card shadow-sm" aria-busy="true">
                {[0, 1, 2].map((i) => (
                  <div key={i} className="flex items-center gap-6 px-5 py-4">
                    <div className="flex-1 space-y-2">
                      <Skeleton className="h-4 w-48" />
                      <Skeleton className="h-3 w-64" />
                    </div>
                    <Skeleton className="hidden h-1.5 w-60 rounded-full sm:block" />
                  </div>
                ))}
              </div>
            ) : recent.length ? (
              <ul className="divide-y overflow-hidden rounded-2xl border bg-card shadow-sm">
                {recent.map((deck) => (
                  <RecentDeckRow key={deck.id} deck={deck} />
                ))}
              </ul>
            ) : (
              <FirstRun />
            )}
          </section>
        </>
      )}
    </div>
  )
}
