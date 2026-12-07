import { Link, useNavigate } from "react-router-dom"
import { ArrowRight, Layers } from "lucide-react"
import { Button } from "@/components/ui/button"
import { formatDate, pluralize } from "@/lib/format"
import { cn } from "@/lib/utils"
import type { Deck } from "@/types"
import { DeckActionsMenu } from "./deck-actions-menu"
import { DeckProgress } from "./deck-progress"

export type DeckLayout = "grid" | "list"

export function DeckCard({ deck, layout = "grid" }: { deck: Deck; layout?: DeckLayout }) {
  const navigate = useNavigate()
  const open = () => navigate(`/decks/${deck.id}`)

  if (layout === "list") {
    return (
      <div className="group relative flex items-center gap-4 px-4 py-3.5 transition-colors duration-150 hover:bg-accent/50 sm:px-5">
        <div className="min-w-0 flex-1">
          <Link
            to={`/decks/${deck.id}`}
            className="block truncate text-sm font-medium outline-none after:absolute after:inset-0 focus-visible:underline"
          >
            {deck.title}
          </Link>
          <p className="mt-0.5 truncate text-[13px] text-muted-foreground">
            {deck.subject} · {pluralize(deck.cards.length, "card")} · {formatDate(deck.createdAt)}
          </p>
        </div>
        <DeckProgress deck={deck} className="hidden w-56 md:flex" />
        <div className="relative z-10 flex items-center gap-1">
          <Button variant="outline" size="sm" asChild className="hidden sm:inline-flex">
            <Link to={`/study/${deck.id}`}>Study</Link>
          </Button>
          <DeckActionsMenu deck={deck} />
        </div>
      </div>
    )
  }

  return (
    <article
      onClick={open}
      className={cn(
        "group relative flex cursor-pointer flex-col rounded-2xl border bg-card p-5 shadow-sm",
        "transition-[box-shadow,border-color,transform] duration-200 ease-[var(--ease-out)]",
        "[@media(hover:hover)]:hover:border-[color-mix(in_oklab,var(--border),var(--foreground)_8%)] [@media(hover:hover)]:hover:shadow-md",
        "has-[a:focus-visible]:ring-3 has-[a:focus-visible]:ring-ring/25",
      )}
    >
      <div className="flex items-start justify-between gap-3">
        <span className="inline-flex h-6 max-w-[70%] items-center truncate rounded-md bg-primary-soft px-2 text-xs font-medium text-primary">
          {deck.subject}
        </span>
        <DeckActionsMenu deck={deck} className="-mt-1 -mr-1.5" />
      </div>

      <h3 className="mt-4 line-clamp-2 text-[15px] leading-snug font-semibold tracking-[-0.01em]">
        <Link to={`/decks/${deck.id}`} className="outline-none" onClick={(e) => e.stopPropagation()}>
          {deck.title}
        </Link>
      </h3>

      <p className="mt-1.5 flex items-center gap-1.5 text-[13px] text-muted-foreground">
        <Layers className="size-3.5" strokeWidth={1.75} />
        {pluralize(deck.cards.length, "card")}
        <span aria-hidden>·</span>
        {formatDate(deck.createdAt)}
      </p>

      <div className="mt-auto pt-6">
        <DeckProgress deck={deck} />
        <div className="mt-4 flex items-center justify-between border-t pt-4">
          <Button
            variant="ghost"
            size="sm"
            className="-ml-2 text-muted-foreground hover:text-foreground"
            onClick={(e) => {
              e.stopPropagation()
              open()
            }}
          >
            Open
          </Button>
          <Button
            variant="secondary"
            size="sm"
            onClick={(e) => {
              e.stopPropagation()
              navigate(`/study/${deck.id}`)
            }}
          >
            Study
            <ArrowRight data-icon="inline-end" className="transition-transform duration-200 group-hover:translate-x-0.5" />
          </Button>
        </div>
      </div>
    </article>
  )
}
