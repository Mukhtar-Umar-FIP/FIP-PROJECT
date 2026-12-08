import { deckProgress } from "@/lib/format"
import { cn } from "@/lib/utils"
import type { Deck } from "@/types"

/**
 * Deck mastery bar: violet for cards marked "Know it", a lighter tint for
 * cards still in practice, and the track for cards not yet reviewed.
 */
export function DeckProgress({ deck, showLabel = true, className }: { deck: Deck; showLabel?: boolean; className?: string }) {
  const p = deckProgress(deck)
  const knownPct = p.total ? (p.known / p.total) * 100 : 0
  const practicePct = p.total ? (p.practice / p.total) * 100 : 0
  const label = p.known + p.practice === 0 ? "Not started" : `${p.percent}% mastered`

  return (
    <div className={cn("flex items-center gap-3", className)}>
      <div
        className="relative h-1.5 flex-1 overflow-hidden rounded-full bg-muted"
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={p.percent}
        aria-label={`${p.percent}% of cards mastered`}
      >
        <div
          className="absolute inset-y-0 left-0 rounded-full bg-primary/25 transition-[width] duration-500 ease-[var(--ease-out)]"
          style={{ width: `${knownPct + practicePct}%` }}
        />
        <div
          className="absolute inset-y-0 left-0 rounded-full bg-primary transition-[width] duration-500 ease-[var(--ease-out)]"
          style={{ width: `${knownPct}%` }}
        />
      </div>
      {showLabel && <span className="tabular w-[92px] shrink-0 text-right text-xs text-muted-foreground">{label}</span>}
    </div>
  )
}
