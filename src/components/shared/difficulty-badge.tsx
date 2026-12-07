import { DIFFICULTY_LABEL } from "@/lib/format"
import { cn } from "@/lib/utils"
import type { Difficulty } from "@/types"

const BARS: Record<Difficulty, number> = { easy: 1, medium: 2, hard: 3 }

/** Compact difficulty indicator: three bars, filled by level. */
export function DifficultyBadge({ difficulty, className }: { difficulty: Difficulty; className?: string }) {
  const filled = BARS[difficulty]
  return (
    <span className={cn("inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground", className)}>
      <span className="flex items-end gap-[2px]" aria-hidden>
        {[1, 2, 3].map((i) => (
          <span
            key={i}
            className={cn("w-[3px] rounded-full", i <= filled ? "bg-primary" : "bg-border")}
            style={{ height: 4 + i * 2.5 }}
          />
        ))}
      </span>
      {DIFFICULTY_LABEL[difficulty]}
    </span>
  )
}
