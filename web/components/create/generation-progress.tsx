import { useEffect, useState } from "react"
import { AnimatePresence, motion } from "motion/react"
import { Check } from "lucide-react"
import { LogoMark } from "@/components/brand/logo"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { cn } from "@/lib/utils"

const STAGES = ["Reading your material", "Identifying key concepts", "Writing questions and answers", "Checking for clarity"]

/** Loading state shown while the deck is generated, with honest staged progress and skeleton cards. */
export function GenerationProgress({ count, onCancel }: { count: number; onCancel(): void }) {
  const [stage, setStage] = useState(0)

  useEffect(() => {
    const id = setInterval(() => setStage((s) => Math.min(s + 1, STAGES.length - 1)), 600)
    return () => clearInterval(id)
  }, [])

  return (
    <div className="mx-auto max-w-3xl" role="status" aria-live="polite">
      <div className="flex flex-col items-center rounded-2xl border bg-card px-6 py-10 text-center shadow-sm">
        <div className="mb-5 flex size-12 items-center justify-center rounded-xl border bg-card shadow-sm">
          <LogoMark className="size-6 animate-pulse" />
        </div>
        <h2 className="text-lg font-semibold tracking-[-0.015em]">Generating {count} flashcards</h2>
        <div className="relative mt-1 h-5 w-full overflow-hidden text-sm text-muted-foreground">
          <AnimatePresence mode="popLayout" initial={false}>
            <motion.p
              key={stage}
              initial={{ opacity: 0, y: 8, filter: "blur(2px)" }}
              animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
              exit={{ opacity: 0, y: -8, filter: "blur(2px)" }}
              transition={{ duration: 0.25, ease: [0.23, 1, 0.32, 1] }}
            >
              {STAGES[stage]}…
            </motion.p>
          </AnimatePresence>
        </div>

        <div className="mt-6 h-1 w-full max-w-xs overflow-hidden rounded-full bg-muted" aria-hidden>
          <div
            className="h-full origin-left rounded-full bg-primary transition-transform duration-700 ease-[var(--ease-out)]"
            style={{ transform: `scaleX(${(stage + 1) / (STAGES.length + 0.6)})` }}
          />
        </div>

        <ol className="mt-6 flex flex-wrap justify-center gap-x-5 gap-y-2 text-xs">
          {STAGES.map((label, i) => (
            <li
              key={label}
              className={cn(
                "flex items-center gap-1.5 transition-colors duration-300",
                i < stage ? "text-foreground" : i === stage ? "text-primary" : "text-muted-foreground/60",
              )}
            >
              <span
                className={cn(
                  "flex size-4 items-center justify-center rounded-full border transition-colors duration-300",
                  i < stage ? "border-primary bg-primary text-white" : i === stage ? "border-primary" : "border-border",
                )}
              >
                {i < stage && <Check className="size-2.5" strokeWidth={3} />}
              </span>
              {label}
            </li>
          ))}
        </ol>

        <Button variant="ghost" size="sm" className="mt-6 text-muted-foreground" onClick={onCancel}>
          Cancel
        </Button>
      </div>

      <div className="mt-5 flex flex-col gap-4" aria-hidden>
        {[0, 1, 2].map((i) => (
          <div key={i} className="rounded-2xl border bg-card shadow-sm" style={{ opacity: 1 - i * 0.25 }}>
            <div className="flex items-center gap-3 border-b px-5 py-3.5">
              <Skeleton className="h-4 w-6" />
              <Skeleton className="h-4 w-28" />
              <Skeleton className="ml-auto h-6 w-40 rounded-lg" />
            </div>
            <div className="grid gap-5 p-5 md:grid-cols-2">
              <div className="space-y-2">
                <Skeleton className="h-3 w-16" />
                <Skeleton className="h-20 w-full rounded-xl" />
              </div>
              <div className="space-y-2">
                <Skeleton className="h-3 w-16" />
                <Skeleton className="h-20 w-full rounded-xl" />
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}
