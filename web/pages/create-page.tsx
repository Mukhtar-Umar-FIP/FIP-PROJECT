import { useCallback, useRef, useState } from "react"
import { useBlocker, useNavigate, useSearchParams } from "react-router-dom"
import { AlertTriangle, ArrowLeft, Check, Info, Loader2, RefreshCw } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { ConfirmDialog } from "@/components/shared/confirm-dialog"
import { PageHeader } from "@/components/shared/page-header"
import { FlashcardEditorList, isCardIncomplete } from "@/components/create/flashcard-editor"
import {
  FlashcardGeneratorForm,
  type GeneratorFormValues,
  type GeneratorSubmission,
} from "@/components/create/flashcard-generator-form"
import { GenerationProgress } from "@/components/create/generation-progress"
import { useDecks } from "@/hooks/use-decks"
import { useSettings } from "@/hooks/use-settings"
import { api } from "@/services"
import { CARD_TYPE_LABEL, DIFFICULTY_LABEL, pluralize } from "@/lib/format"
import { cn } from "@/lib/utils"
import type { Flashcard } from "@/types"

type Phase = "compose" | "generating" | "review" | "error"

const STEPS = ["Add material", "Generate", "Review & save"]

function Stepper({ phase }: { phase: Phase }) {
  const current = phase === "compose" ? 0 : phase === "review" ? 2 : 1
  return (
    <ol className="mb-8 flex items-center gap-2 text-[13px] sm:gap-3" aria-label="Progress">
      {STEPS.map((label, i) => {
        const done = i < current
        const active = i === current
        return (
          <li key={label} className="flex items-center gap-2 sm:gap-3" aria-current={active ? "step" : undefined}>
            <span className={cn("flex items-center gap-2 font-medium transition-colors duration-200", active ? "text-foreground" : done ? "text-foreground/70" : "text-muted-foreground")}>
              <span
                className={cn(
                  "tabular flex size-5 items-center justify-center rounded-full text-[11px] font-semibold transition-colors duration-200",
                  done ? "bg-primary text-white" : active ? "bg-foreground text-background" : "bg-muted text-muted-foreground",
                )}
              >
                {done ? <Check className="size-3" strokeWidth={3} /> : i + 1}
              </span>
              <span className={cn(!active && "hidden sm:inline")}>{label}</span>
            </span>
            {i < STEPS.length - 1 && <span className="h-px w-5 bg-border sm:w-10" aria-hidden />}
          </li>
        )
      })}
    </ol>
  )
}

export function CreatePage() {
  const { settings } = useSettings()
  const { createDeck } = useDecks()
  const navigate = useNavigate()
  const [params] = useSearchParams()

  const [phase, setPhase] = useState<Phase>("compose")
  const [file, setFile] = useState<File | null>(null)
  const formValues = useRef<GeneratorFormValues>({
    title: "",
    subject: "",
    notes: "",
    fileText: "",
    fileUnreadable: false,
    count: String(settings.defaults.count) as GeneratorFormValues["count"],
    difficulty: settings.defaults.difficulty,
    cardType: settings.defaults.cardType,
  })
  const [submission, setSubmission] = useState<GeneratorSubmission | null>(null)
  const [cards, setCards] = useState<Flashcard[]>([])
  const [notice, setNotice] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [showErrors, setShowErrors] = useState(false)
  const [focusId, setFocusId] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [edited, setEdited] = useState(false)
  const [regenOpen, setRegenOpen] = useState(false)
  const saved = useRef(false)
  const abortRef = useRef<AbortController | null>(null)

  const blocker = useBlocker(
    ({ currentLocation, nextLocation }) =>
      phase === "review" && !saved.current && currentLocation.pathname !== nextLocation.pathname,
  )

  const generate = useCallback(
    async (input: GeneratorSubmission) => {
      abortRef.current?.abort()
      const controller = new AbortController()
      abortRef.current = controller
      setSubmission(input)
      setPhase("generating")
      setError(null)
      window.scrollTo({ top: 0 })
      try {
        const result = await api.generation.generate(
          {
            ...input,
            focus: settings.ai.focus,
            includeTopics: settings.ai.includeTopics,
          },
          controller.signal,
        )
        setCards(result.cards)
        setNotice(result.notice ?? null)
        setShowErrors(false)
        setEdited(false)
        setPhase("review")
        toast.success(`${pluralize(result.cards.length, "flashcard")} generated`, {
          description: "Review and edit them before saving.",
        })
      } catch (e) {
        if (e instanceof DOMException && e.name === "AbortError") return
        setError(e instanceof Error ? e.message : "Something went wrong while generating your flashcards.")
        setPhase("error")
      }
    },
    [settings.ai.focus, settings.ai.includeTopics],
  )

  const cancel = () => {
    abortRef.current?.abort()
    setPhase("compose")
    toast("Generation cancelled")
  }

  const updateCards = (next: Flashcard[]) => {
    setCards(next)
    setEdited(true)
  }

  const save = async () => {
    if (!submission) return
    const incomplete = cards.filter(isCardIncomplete)
    if (incomplete.length) {
      setShowErrors(true)
      toast.error(`${pluralize(incomplete.length, "card")} ${incomplete.length === 1 ? "is" : "are"} missing a question or answer`)
      document.getElementById(`${incomplete[0].id}-${incomplete[0].question.trim() ? "a" : "q"}`)?.focus()
      return
    }
    setSaving(true)
    try {
      const deck = await createDeck({
        title: submission.title,
        subject: submission.subject,
        difficulty: submission.difficulty,
        cardType: submission.cardType,
        cards: cards.map((c) => ({ ...c, question: c.question.trim(), answer: c.answer.trim(), topic: c.topic.trim() || submission.subject })),
      })
      saved.current = true
      toast.success("Deck saved", {
        description: deck.title,
        action: { label: "Study now", onClick: () => navigate(`/study/${deck.id}`) },
      })
      navigate(`/decks/${deck.id}`)
    } catch (e) {
      toast.error("Couldn't save your deck", { description: e instanceof Error ? e.message : undefined })
    } finally {
      setSaving(false)
    }
  }

  return (
    <>
      <PageHeader
        title="Create flashcards"
        description="Turn your notes into a deck of study cards. You'll be able to review everything before it's saved."
      />
      <Stepper phase={phase} />

      {phase === "compose" && (
        <FlashcardGeneratorForm
          defaultValues={formValues.current}
          file={file}
          onFileChange={setFile}
          loadSample={params.get("sample") === "1"}
          onValuesChange={(v) => (formValues.current = v)}
          onSubmit={generate}
        />
      )}

      {phase === "generating" && submission && <GenerationProgress count={submission.count} onCancel={cancel} />}

      {phase === "error" && (
        <div className="mx-auto flex max-w-lg flex-col items-center rounded-2xl border bg-card px-6 py-12 text-center shadow-sm" role="alert">
          <div className="mb-4 flex size-11 items-center justify-center rounded-xl bg-destructive/10 text-destructive">
            <AlertTriangle className="size-5" strokeWidth={1.75} />
          </div>
          <h2 className="text-base font-semibold">We couldn't generate flashcards</h2>
          <p className="mt-1.5 max-w-sm text-sm leading-relaxed text-muted-foreground">{error}</p>
          <div className="mt-6 flex gap-2">
            <Button variant="outline" onClick={() => setPhase("compose")}>
              <ArrowLeft data-icon="inline-start" /> Edit material
            </Button>
            {submission && (
              <Button onClick={() => generate(submission)}>
                <RefreshCw data-icon="inline-start" /> Try again
              </Button>
            )}
          </div>
        </div>
      )}

      {phase === "review" && submission && (
        <div className="animate-in fade-in-0 slide-in-from-bottom-2 duration-300 ease-[var(--ease-out)]">
          <div className="sticky top-14 z-30 -mx-4 mb-5 border-b bg-background/85 px-4 py-3 backdrop-blur-md sm:-mx-6 sm:px-6 lg:top-0 lg:-mx-10 lg:px-10">
            <div className="flex flex-wrap items-center gap-3">
              <div className="min-w-0 flex-1">
                <h2 className="truncate text-base font-semibold tracking-[-0.01em]">{submission.title}</h2>
                <p className="truncate text-[13px] text-muted-foreground">
                  {submission.subject} · {pluralize(cards.length, "card")} · {DIFFICULTY_LABEL[submission.difficulty]} · {CARD_TYPE_LABEL[submission.cardType]}
                </p>
              </div>
              <div className="flex w-full items-center gap-2 sm:w-auto">
                <Button variant="ghost" onClick={() => setPhase("compose")} className="text-muted-foreground">
                  <ArrowLeft data-icon="inline-start" /> <span className="hidden md:inline">Edit material</span>
                  <span className="md:hidden">Back</span>
                </Button>
                <Button variant="outline" onClick={() => (edited ? setRegenOpen(true) : generate(submission))} className="flex-1 sm:flex-none">
                  <RefreshCw data-icon="inline-start" /> Regenerate
                </Button>
                <Button onClick={save} disabled={saving} className="flex-1 sm:flex-none">
                  {saving ? <Loader2 className="animate-spin" data-icon="inline-start" /> : <Check data-icon="inline-start" />}
                  {saving ? "Saving…" : "Save deck"}
                </Button>
              </div>
            </div>
          </div>

          {notice && (
            <div className="mb-5 flex items-start gap-2.5 rounded-xl border border-warning/25 bg-warning-soft px-4 py-3 text-[13px] text-foreground">
              <Info className="mt-px size-4 shrink-0 text-warning" />
              {notice}
            </div>
          )}

          <FlashcardEditorList
            cards={cards}
            onChange={updateCards}
            defaultDifficulty={submission.difficulty}
            defaultTopic={submission.subject}
            showErrors={showErrors}
            focusId={focusId}
            onAdd={setFocusId}
          />
        </div>
      )}

      <ConfirmDialog
        open={regenOpen}
        onOpenChange={setRegenOpen}
        title="Regenerate this deck?"
        description="Your edits to the current cards will be replaced with a fresh set generated from the same material."
        confirmLabel="Regenerate"
        onConfirm={() => {
          if (submission) void generate(submission)
        }}
      />

      <ConfirmDialog
        open={blocker.state === "blocked"}
        onOpenChange={(open) => !open && blocker.state === "blocked" && blocker.reset()}
        title="Discard these flashcards?"
        description="You haven't saved this deck yet. If you leave now, the generated cards will be lost."
        confirmLabel="Discard and leave"
        cancelLabel="Keep editing"
        destructive
        onConfirm={() => {
          if (blocker.state === "blocked") blocker.proceed()
        }}
      />
    </>
  )
}
