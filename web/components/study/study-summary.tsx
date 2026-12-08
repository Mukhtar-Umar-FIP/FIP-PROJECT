import { motion } from "motion/react"
import { ArrowLeft, CheckCircle2, RotateCcw, Target } from "lucide-react"
import { Button } from "@/components/ui/button"
import { DeckProgress } from "@/components/decks/deck-progress"
import { pluralize } from "@/lib/format"
import type { Deck } from "@/types"

interface StudySummaryProps {
  deck: Deck
  reviewed: number
  known: number
  practice: number
  onPracticeMissed(): void
  onRestart(): void
  onExit(): void
}

export function StudySummary({ deck, reviewed, known, practice, onPracticeMissed, onRestart, onExit }: StudySummaryProps) {
  const stats = [
    { label: "Cards reviewed", value: reviewed, className: "text-foreground" },
    { label: "Known", value: known, className: "text-success" },
    { label: "Need practice", value: practice, className: "text-warning" },
  ]
  const allKnown = reviewed > 0 && practice === 0

  return (
    <motion.div
      initial={{ opacity: 0, transform: "translateY(12px) scale(0.98)" }}
      animate={{ opacity: 1, transform: "translateY(0px) scale(1)" }}
      transition={{ type: "spring", duration: 0.5, bounce: 0.15 }}
      className="mx-auto w-full max-w-lg rounded-3xl border bg-card p-6 text-center shadow-lg sm:p-10"
      role="status"
    >
      <div className="mx-auto mb-5 flex size-12 items-center justify-center rounded-2xl bg-primary-soft text-primary">
        {allKnown ? <CheckCircle2 className="size-6" strokeWidth={1.75} /> : <Target className="size-6" strokeWidth={1.75} />}
      </div>
      <h2 className="text-xl font-semibold tracking-[-0.02em]">{reviewed === 0 ? "Session ended" : allKnown ? "Great session" : "Session complete"}</h2>
      <p className="mx-auto mt-1.5 max-w-sm text-sm leading-relaxed text-muted-foreground">
        {reviewed === 0
          ? "You didn't rate any cards this time. Mark cards as Know it or Need practice to track progress."
          : allKnown
            ? `You knew every card you reviewed. Nicely done.`
            : `You reviewed ${pluralize(reviewed, "card")}. Go over the ones you missed while they're fresh.`}
      </p>

      <dl className="mt-8 grid grid-cols-3 divide-x rounded-2xl border">
        {stats.map((s, i) => (
          <motion.div
            key={s.label}
            initial={{ opacity: 0, transform: "translateY(6px)" }}
            animate={{ opacity: 1, transform: "translateY(0px)" }}
            transition={{ delay: 0.12 + i * 0.06, duration: 0.3, ease: [0.23, 1, 0.32, 1] }}
            className="px-2 py-4"
          >
            <dd className={`tabular text-2xl font-semibold tracking-[-0.02em] ${s.className}`}>{s.value}</dd>
            <dt className="mt-0.5 text-xs text-muted-foreground">{s.label}</dt>
          </motion.div>
        ))}
      </dl>

      <div className="mt-6 text-left">
        <p className="mb-2 text-xs font-medium text-muted-foreground">Deck mastery</p>
        <DeckProgress deck={deck} />
      </div>

      <div className="mt-8 flex flex-col gap-2">
        {practice > 0 && (
          <Button size="lg" onClick={onPracticeMissed}>
            <Target data-icon="inline-start" /> Practise {pluralize(practice, "missed card")}
          </Button>
        )}
        <div className="grid grid-cols-2 gap-2">
          <Button size="lg" variant="outline" onClick={onRestart}>
            <RotateCcw data-icon="inline-start" /> Study again
          </Button>
          <Button size="lg" variant={practice > 0 ? "ghost" : "secondary"} onClick={onExit}>
            <ArrowLeft data-icon="inline-start" /> Back to deck
          </Button>
        </div>
      </div>
    </motion.div>
  )
}
