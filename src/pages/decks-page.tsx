import { useMemo } from "react"
import { Link, useSearchParams } from "react-router-dom"
import { BookOpen, LayoutGrid, List, Plus, Search, SearchX, X } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
import { DeckGrid, DeckGridSkeleton } from "@/components/decks/deck-grid"
import type { DeckLayout } from "@/components/decks/deck-card"
import { EmptyState } from "@/components/shared/empty-state"
import { PageHeader } from "@/components/shared/page-header"
import { useDecks } from "@/hooks/use-decks"
import { deckProgress, pluralize } from "@/lib/format"
import { cn } from "@/lib/utils"
import type { Deck } from "@/types"
import { LoadError } from "./load-error"

const SORTS = {
  newest: { label: "Newest first", fn: (a: Deck, b: Deck) => b.createdAt.localeCompare(a.createdAt) },
  oldest: { label: "Oldest first", fn: (a: Deck, b: Deck) => a.createdAt.localeCompare(b.createdAt) },
  title: { label: "Title A–Z", fn: (a: Deck, b: Deck) => a.title.localeCompare(b.title) },
  cards: { label: "Most cards", fn: (a: Deck, b: Deck) => b.cards.length - a.cards.length },
  progress: { label: "Least mastered", fn: (a: Deck, b: Deck) => deckProgress(a).percent - deckProgress(b).percent },
} as const
type SortKey = keyof typeof SORTS

const ALL = "all"

export function DecksPage() {
  const { decks, status, error, reload } = useDecks()
  const [params, setParams] = useSearchParams()

  const query = params.get("q") ?? ""
  const subject = params.get("subject") ?? ALL
  const sort = (params.get("sort") as SortKey) in SORTS ? (params.get("sort") as SortKey) : "newest"
  const layout: DeckLayout = params.get("view") === "list" ? "list" : "grid"

  const setParam = (key: string, value: string, fallback: string) => {
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev)
        if (!value || value === fallback) next.delete(key)
        else next.set(key, value)
        return next
      },
      { replace: true },
    )
  }

  const subjects = useMemo(
    () => [...new Set(decks.map((d) => d.subject))].sort((a, b) => a.localeCompare(b)),
    [decks],
  )

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    return decks
      .filter((d) => subject === ALL || d.subject === subject)
      .filter(
        (d) =>
          !q ||
          d.title.toLowerCase().includes(q) ||
          d.subject.toLowerCase().includes(q) ||
          d.cards.some((c) => c.topic.toLowerCase().includes(q)),
      )
      .sort(SORTS[sort].fn)
  }, [decks, query, subject, sort])

  const filtersActive = query.trim() !== "" || subject !== ALL
  const clearFilters = () => setParams(layout === "list" ? { view: "list" } : {}, { replace: true })

  return (
    <>
      <PageHeader
        title="My decks"
        description={
          status === "ready" && decks.length
            ? `${pluralize(decks.length, "deck")} · ${pluralize(decks.reduce((n, d) => n + d.cards.length, 0), "card")}`
            : "All of your saved flashcard decks in one place."
        }
        actions={
          <Button asChild>
            <Link to="/create">
              <Plus data-icon="inline-start" /> New deck
            </Link>
          </Button>
        }
      />

      {status === "error" ? (
        <LoadError message={error} onRetry={reload} />
      ) : status === "ready" && decks.length === 0 ? (
        <EmptyState
          icon={BookOpen}
          title="No decks yet"
          description="Decks you create will appear here. Start by pasting some lecture notes — FlashGen will do the rest."
          actions={
            <>
              <Button asChild>
                <Link to="/create">
                  <Plus data-icon="inline-start" /> Create a deck
                </Link>
              </Button>
              <Button asChild variant="outline">
                <Link to="/create?sample=1">Try with sample notes</Link>
              </Button>
            </>
          }
        />
      ) : (
        <>
          <div className="mb-6 flex flex-col gap-2 sm:flex-row sm:items-center">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                type="search"
                value={query}
                onChange={(e) => setParam("q", e.target.value, "")}
                placeholder="Search decks, subjects or topics"
                aria-label="Search decks"
                className="pr-9 pl-9 [&::-webkit-search-cancel-button]:hidden"
              />
              {query && (
                <button
                  type="button"
                  onClick={() => setParam("q", "", "")}
                  aria-label="Clear search"
                  className="absolute top-1/2 right-2 flex size-6 -translate-y-1/2 items-center justify-center rounded-md text-muted-foreground outline-none hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/30"
                >
                  <X className="size-3.5" />
                </button>
              )}
            </div>
            <div className="flex gap-2">
              <Select value={subject} onValueChange={(v) => setParam("subject", v, ALL)}>
                <SelectTrigger className="min-w-0 flex-1 sm:w-44 sm:flex-none" aria-label="Filter by subject">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent position="popper" align="end">
                  <SelectItem value={ALL}>All subjects</SelectItem>
                  {subjects.map((s) => (
                    <SelectItem key={s} value={s}>
                      {s}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Select value={sort} onValueChange={(v) => setParam("sort", v, "newest")}>
                <SelectTrigger className="min-w-0 flex-1 sm:w-40 sm:flex-none" aria-label="Sort decks">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent position="popper" align="end">
                  {(Object.keys(SORTS) as SortKey[]).map((key) => (
                    <SelectItem key={key} value={key}>
                      {SORTS[key].label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <div className="hidden shrink-0 rounded-[10px] border bg-card p-0.5 shadow-xs sm:flex" role="group" aria-label="Layout">
                {(["grid", "list"] as const).map((v) => {
                  const Icon = v === "grid" ? LayoutGrid : List
                  return (
                    <Tooltip key={v}>
                      <TooltipTrigger asChild>
                        <button
                          type="button"
                          aria-pressed={layout === v}
                          aria-label={`${v === "grid" ? "Grid" : "List"} view`}
                          onClick={() => setParam("view", v, "grid")}
                          className={cn(
                            "flex size-[34px] items-center justify-center rounded-[8px] outline-none transition-colors duration-150 focus-visible:ring-2 focus-visible:ring-ring/30",
                            layout === v ? "bg-accent text-foreground" : "text-muted-foreground hover:text-foreground",
                          )}
                        >
                          <Icon className="size-4" strokeWidth={1.75} />
                        </button>
                      </TooltipTrigger>
                      <TooltipContent>{v === "grid" ? "Grid view" : "List view"}</TooltipContent>
                    </Tooltip>
                  )
                })}
              </div>
            </div>
          </div>

          {status === "loading" ? (
            <DeckGridSkeleton />
          ) : filtered.length ? (
            <>
              {filtersActive && (
                <p className="mb-4 text-[13px] text-muted-foreground" aria-live="polite">
                  Showing {pluralize(filtered.length, "deck")} of {decks.length}
                </p>
              )}
              <DeckGrid decks={filtered} layout={layout} />
            </>
          ) : (
            <EmptyState
              icon={SearchX}
              title="No matching decks"
              description={
                query
                  ? `Nothing matches “${query.trim()}”${subject !== ALL ? ` in ${subject}` : ""}. Try a different search.`
                  : "No decks match these filters."
              }
              actions={
                <Button variant="outline" onClick={clearFilters}>
                  Clear filters
                </Button>
              }
            />
          )}
        </>
      )}
    </>
  )
}
