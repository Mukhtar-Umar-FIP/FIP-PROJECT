import { motion, useReducedMotion } from "motion/react"
import { DifficultyBadge } from "@/components/shared/difficulty-badge"
import { PageRef } from "@/components/shared/page-ref"
import { cn } from "@/lib/utils"
import type { CardStatus, Flashcard as FlashcardData } from "@/types"

interface FlashcardProps {
  card: FlashcardData
  flipped: boolean
  onFlip(): void
  status?: CardStatus
  className?: string
}

function Face({
  side,
  card,
  status,
}: {
  side: "front" | "back"
  card: FlashcardData
  status?: CardStatus
}) {
  const isFront = side === "front"
  return (
    <div
      className={cn(
        "backface-hidden absolute inset-0 flex flex-col rounded-3xl border bg-card p-6 shadow-lg sm:p-10",
        !isFront && "[transform:rotateY(180deg)]",
      )}
    >
      <div className="flex items-center justify-between gap-3">
        <span
          className={cn(
            "text-xs font-semibold tracking-[0.08em] uppercase",
            isFront ? "text-muted-foreground" : "text-primary",
          )}
        >
          {isFront ? "Question" : "Answer"}
        </span>
        <div className="flex items-center gap-3">
          {status && (
            <span
              className={cn(
                "rounded-full px-2 py-0.5 text-[11px] font-medium",
                status === "known" ? "bg-success-soft text-success" : "bg-warning-soft text-warning",
              )}
            >
              {status === "known" ? "Known" : "Practising"}
            </span>
          )}
          <DifficultyBadge difficulty={card.difficulty} />
        </div>
      </div>

      <div className="scrollbar-thin -mx-2 my-4 flex flex-1 items-center justify-center overflow-y-auto px-2">
        <p
          className={cn(
            "max-w-xl text-center text-pretty",
            isFront
              ? "text-xl leading-snug font-medium tracking-[-0.015em] sm:text-2xl sm:leading-[1.35]"
              : "text-lg leading-relaxed text-foreground/90 sm:text-xl sm:leading-relaxed",
          )}
        >
          {isFront ? card.question : card.answer}
        </p>
      </div>

      <div className="flex items-center justify-between gap-3 text-xs text-muted-foreground">
        <span className="flex min-w-0 items-center gap-2">
          <span className="truncate">{card.topic}</span>
          <PageRef page={card.sourcePage} />
        </span>
        <span className="hidden shrink-0 sm:inline">{isFront ? "Click or press Space to reveal" : "Click to see question"}</span>
        <span className="shrink-0 sm:hidden">Tap to flip</span>
      </div>
    </div>
  )
}

export function Flashcard({ card, flipped, onFlip, status, className }: FlashcardProps) {
  const reduce = useReducedMotion()

  return (
    <div className={cn("[perspective:1600px]", className)}>
      <motion.div
        role="button"
        tabIndex={0}
        data-flashcard
        aria-pressed={flipped}
        aria-label={flipped ? `Answer: ${card.answer}. Activate to show the question.` : `Question: ${card.question}. Activate to reveal the answer.`}
        onClick={onFlip}
        initial={false}
        animate={reduce ? { opacity: 1 } : { rotateY: flipped ? 180 : 0 }}
        transition={{ type: "spring", duration: 0.6, bounce: 0.12 }}
        className="preserve-3d relative size-full cursor-pointer rounded-3xl outline-none select-none focus-visible:ring-4 focus-visible:ring-ring/25"
      >
        {reduce ? (
          <Face side={flipped ? "back" : "front"} card={card} status={status} />
        ) : (
          <>
            <Face side="front" card={card} status={status} />
            <Face side="back" card={card} status={status} />
          </>
        )}
      </motion.div>
    </div>
  )
}
