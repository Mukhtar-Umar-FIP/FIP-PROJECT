import { cn } from "@/lib/utils"

interface StudyProgressProps {
  /** Zero-based index of the current card. */
  index: number
  total: number
  answered: number
  className?: string
}

export function StudyProgress({ index, total, answered, className }: StudyProgressProps) {
  const pct = total ? (answered / total) * 100 : 0
  return (
    <div className={cn("w-full", className)}>
      <div className="mb-2 flex items-baseline justify-between text-[13px]">
        <span className="font-medium text-foreground tabular">
          Card {Math.min(index + 1, total)} <span className="text-muted-foreground">of {total}</span>
        </span>
        <span className="text-muted-foreground tabular">{answered} reviewed</span>
      </div>
      <div
        className="h-1 overflow-hidden rounded-full bg-muted"
        role="progressbar"
        aria-label="Session progress"
        aria-valuemin={0}
        aria-valuemax={total}
        aria-valuenow={answered}
      >
        <div
          className="h-full origin-left rounded-full bg-primary transition-transform duration-500 ease-[var(--ease-out)]"
          style={{ transform: `scaleX(${pct / 100})` }}
        />
      </div>
    </div>
  )
}
