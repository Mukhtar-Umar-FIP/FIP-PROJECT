import { AnimatePresence, motion } from "motion/react"
import { Plus, Trash2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
import { PageRef } from "@/components/shared/page-ref"
import { SegmentedControl } from "@/components/shared/segmented-control"
import { createId } from "@/lib/id"
import { cn } from "@/lib/utils"
import type { Difficulty, Flashcard } from "@/types"
import { DIFFICULTY_OPTIONS } from "./options"

export function isCardIncomplete(card: Flashcard) {
  return !card.question.trim() || !card.answer.trim()
}

export function createBlankCard(difficulty: Difficulty, topic: string): Flashcard {
  return { id: createId("card"), question: "", answer: "", difficulty, topic }
}

interface FlashcardEditorProps {
  card: Flashcard
  index: number
  onChange(card: Flashcard): void
  onDelete(): void
  canDelete: boolean
  showErrors?: boolean
  autoFocus?: boolean
}

export function FlashcardEditor({ card, index, onChange, onDelete, canDelete, showErrors, autoFocus }: FlashcardEditorProps) {
  const qId = `${card.id}-q`
  const aId = `${card.id}-a`
  const qMissing = showErrors && !card.question.trim()
  const aMissing = showErrors && !card.answer.trim()

  return (
    <div className="rounded-2xl border bg-card shadow-sm">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b px-4 py-2.5 sm:px-5">
        <span className="tabular text-[13px] font-semibold text-muted-foreground">{String(index + 1).padStart(2, "0")}</span>
        <input
          value={card.topic}
          onChange={(e) => onChange({ ...card, topic: e.target.value })}
          placeholder="Topic"
          aria-label={`Topic for card ${index + 1}`}
          maxLength={40}
          className="h-7 min-w-0 flex-1 rounded-md bg-transparent px-1.5 text-[13px] font-medium outline-none transition-colors placeholder:text-muted-foreground hover:bg-accent focus-visible:bg-accent focus-visible:ring-2 focus-visible:ring-ring/25"
        />
        <PageRef page={card.sourcePage} />
        <SegmentedControl
          size="sm"
          aria-label={`Difficulty for card ${index + 1}`}
          value={card.difficulty}
          onChange={(difficulty) => onChange({ ...card, difficulty })}
          options={DIFFICULTY_OPTIONS}
          className="order-last w-full sm:order-none sm:w-[210px]"
        />
        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              type="button"
              variant="destructive-ghost"
              size="icon-sm"
              onClick={onDelete}
              disabled={!canDelete}
              aria-label={`Delete card ${index + 1}`}
              className="-mr-2 text-muted-foreground hover:text-destructive"
            >
              <Trash2 className="size-4" strokeWidth={1.75} />
            </Button>
          </TooltipTrigger>
          <TooltipContent>{canDelete ? "Delete card" : "A deck needs at least one card"}</TooltipContent>
        </Tooltip>
      </div>

      <div className="grid gap-4 p-4 sm:p-5 md:grid-cols-2 md:gap-5">
        <div>
          <Label htmlFor={qId} className="mb-2 text-xs font-medium text-muted-foreground">
            Question
          </Label>
          <Textarea
            id={qId}
            value={card.question}
            autoFocus={autoFocus}
            onChange={(e) => onChange({ ...card, question: e.target.value })}
            placeholder="What do you want to be asked?"
            aria-invalid={qMissing || undefined}
            className="min-h-24 text-[15px] font-medium md:text-[15px]"
          />
          {qMissing && <p className="mt-1.5 text-xs text-destructive">Add a question.</p>}
        </div>
        <div>
          <Label htmlFor={aId} className="mb-2 text-xs font-medium text-muted-foreground">
            Answer
          </Label>
          <Textarea
            id={aId}
            value={card.answer}
            onChange={(e) => onChange({ ...card, answer: e.target.value })}
            placeholder="The answer you'll check yourself against"
            aria-invalid={aMissing || undefined}
            className="min-h-24 text-[15px] md:text-[15px]"
          />
          {aMissing && <p className="mt-1.5 text-xs text-destructive">Add an answer.</p>}
        </div>
      </div>
    </div>
  )
}

interface FlashcardEditorListProps {
  cards: Flashcard[]
  onChange(cards: Flashcard[]): void
  defaultDifficulty: Difficulty
  defaultTopic: string
  showErrors?: boolean
  /** Id of a newly added card to focus. */
  focusId?: string | null
  onAdd?(id: string): void
}

export function FlashcardEditorList({
  cards,
  onChange,
  defaultDifficulty,
  defaultTopic,
  showErrors,
  focusId,
  onAdd,
}: FlashcardEditorListProps) {
  const add = () => {
    const card = createBlankCard(defaultDifficulty, defaultTopic)
    onChange([...cards, card])
    onAdd?.(card.id)
  }

  return (
    <div>
      <ol className="flex flex-col gap-4">
        <AnimatePresence initial={false}>
          {cards.map((card, i) => (
            <motion.li
              key={card.id}
              layout="position"
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: "auto" }}
              exit={{ opacity: 0, height: 0, marginTop: -16 }}
              transition={{ duration: 0.24, ease: [0.23, 1, 0.32, 1] }}
              className="overflow-hidden p-px"
            >
              <FlashcardEditor
                card={card}
                index={i}
                canDelete={cards.length > 1}
                showErrors={showErrors}
                autoFocus={card.id === focusId}
                onChange={(next) => onChange(cards.map((c) => (c.id === next.id ? next : c)))}
                onDelete={() => onChange(cards.filter((c) => c.id !== card.id))}
              />
            </motion.li>
          ))}
        </AnimatePresence>
      </ol>
      <button
        type="button"
        onClick={add}
        className={cn(
          "pressable mt-4 flex h-14 w-full items-center justify-center gap-2 rounded-2xl border border-dashed text-sm font-medium text-muted-foreground outline-none",
          "transition-colors duration-150 hover:border-primary/50 hover:bg-primary-soft/50 hover:text-primary focus-visible:ring-3 focus-visible:ring-ring/25",
        )}
      >
        <Plus className="size-4" /> Add flashcard
      </button>
    </div>
  )
}
