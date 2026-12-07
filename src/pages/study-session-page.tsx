import { useCallback, useEffect, useMemo, useState } from "react"
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom"
import { AnimatePresence, motion } from "motion/react"
import { ArrowLeft, ChevronLeft, ChevronRight, FileQuestion, Keyboard, Loader2, ThumbsUp, X, RotateCw } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
import { EmptyState } from "@/components/shared/empty-state"
import { Kbd } from "@/components/shared/kbd"
import { ShortcutsDialog } from "@/components/shared/shortcuts-dialog"
import { Flashcard } from "@/components/study/flashcard"
import { StudyProgress } from "@/components/study/study-progress"
import { StudySummary } from "@/components/study/study-summary"
import { useDecks, useDeck } from "@/hooks/use-decks"
import { useSettings } from "@/hooks/use-settings"
import type { CardStatus, Deck } from "@/types"

type Mode = "all" | "practice"

function shuffle<T>(items: T[]) {
  const a = [...items]
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[a[i], a[j]] = [a[j], a[i]]
  }
  return a
}

function buildOrder(deck: Deck, mode: Mode, shuffled: boolean) {
  let ids = deck.cards.map((c) => c.id)
  if (mode === "practice") {
    const practice = ids.filter((id) => deck.progress.cardStatus[id] === "practice")
    if (practice.length) ids = practice
  }
  return shuffled ? shuffle(ids) : ids
}

function isTypingTarget(target: EventTarget | null) {
  const el = target as HTMLElement | null
  if (!el) return false
  return !!el.closest("input, textarea, select, [contenteditable='true'], [role='dialog'], [role='menu']")
}

function StudySession({ deck, initialMode }: { deck: Deck; initialMode: Mode }) {
  const navigate = useNavigate()
  const { recordReview, completeSession } = useDecks()
  const { settings } = useSettings()

  const [order, setOrder] = useState(() => buildOrder(deck, initialMode, settings.ai.shuffleStudy))
  const [index, setIndex] = useState(0)
  const [direction, setDirection] = useState(1)
  const [flipped, setFlipped] = useState(false)
  const [results, setResults] = useState<Record<string, CardStatus>>({})
  const [finished, setFinished] = useState(false)
  const [shortcutsOpen, setShortcutsOpen] = useState(false)

  const cardsById = useMemo(() => new Map(deck.cards.map((c) => [c.id, c])), [deck.cards])
  const total = order.length
  const card = cardsById.get(order[index])
  const answered = Object.keys(results).length

  const finish = useCallback(() => {
    setFinished(true)
    if (Object.keys(results).length) void completeSession(deck.id)
  }, [completeSession, deck.id, results])

  const go = useCallback(
    (delta: number) => {
      const next = index + delta
      if (next < 0) return
      if (next >= total) {
        finish()
        return
      }
      setDirection(delta)
      setFlipped(false)
      setIndex(next)
    },
    [index, total, finish],
  )

  const mark = useCallback(
    (status: CardStatus) => {
      if (!card) return
      setResults((r) => ({ ...r, [card.id]: status }))
      recordReview(deck.id, card.id, status).catch(() => toast.error("Couldn't save progress for this card"))
      if (index + 1 >= total) {
        setFinished(true)
        void completeSession(deck.id)
      } else {
        setDirection(1)
        setFlipped(false)
        setIndex(index + 1)
      }
    },
    [card, deck.id, index, total, recordReview, completeSession],
  )

  const restart = (mode: Mode) => {
    const source = mode === "practice" ? { ...deck, progress: { ...deck.progress, cardStatus: { ...deck.progress.cardStatus, ...results } } } : deck
    setOrder(buildOrder(source, mode, settings.ai.shuffleStudy))
    setIndex(0)
    setDirection(1)
    setFlipped(false)
    setResults({})
    setFinished(false)
  }

  const exit = useCallback(() => navigate(`/decks/${deck.id}`), [navigate, deck.id])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey || isTypingTarget(e.target)) return
      if (e.key === "Escape") {
        exit()
        return
      }
      if (finished) return
      const onButton = (e.target as HTMLElement | null)?.closest("button, a")
      switch (e.key) {
        case "ArrowRight":
          e.preventDefault()
          go(1)
          break
        case "ArrowLeft":
          e.preventDefault()
          go(-1)
          break
        case " ":
        case "Enter":
          // Let focused buttons handle their own activation.
          if (onButton) return
          e.preventDefault()
          setFlipped((f) => !f)
          break
        case "1":
          mark("practice")
          break
        case "2":
          mark("known")
          break
        case "?":
          setShortcutsOpen(true)
          break
      }
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [go, mark, exit, finished])

  // A study session is distraction-free: clear any toasts carried over from other pages.
  useEffect(() => {
    toast.dismiss()
  }, [])

  const sessionKnown = Object.values(results).filter((s) => s === "known").length
  const sessionPractice = answered - sessionKnown

  return (
    <div className="flex min-h-dvh flex-col bg-background">
      <header className="mx-auto flex w-full max-w-4xl items-center gap-3 px-4 pt-[max(1rem,env(safe-area-inset-top))] sm:px-6 sm:pt-6">
        <Tooltip>
          <TooltipTrigger asChild>
            <Button variant="ghost" size="icon" onClick={exit} aria-label="Exit study session" className="-ml-2">
              <X className="size-5" strokeWidth={1.75} />
            </Button>
          </TooltipTrigger>
          <TooltipContent>
            Exit <Kbd className="ml-1 h-4 border-background/20 bg-transparent text-background/70">Esc</Kbd>
          </TooltipContent>
        </Tooltip>
        <div className="min-w-0 flex-1 text-center">
          <h1 className="truncate text-sm font-semibold tracking-[-0.01em]">{deck.title}</h1>
          <p className="truncate text-xs text-muted-foreground">
            {deck.subject}
            {initialMode === "practice" || total < deck.cards.length ? " · Practice round" : ""}
          </p>
        </div>
        <Tooltip>
          <TooltipTrigger asChild>
            <Button variant="ghost" size="icon" onClick={() => setShortcutsOpen(true)} aria-label="Keyboard shortcuts" className="-mr-2">
              <Keyboard className="size-5" strokeWidth={1.75} />
            </Button>
          </TooltipTrigger>
          <TooltipContent>Keyboard shortcuts</TooltipContent>
        </Tooltip>
      </header>

      <main className="mx-auto flex w-full max-w-4xl flex-1 flex-col px-4 pb-[max(1.5rem,env(safe-area-inset-bottom))] sm:px-6">
        {finished ? (
          <div className="flex flex-1 items-center py-10">
            <StudySummary
              deck={deck}
              reviewed={answered}
              known={sessionKnown}
              practice={sessionPractice}
              onPracticeMissed={() => restart("practice")}
              onRestart={() => restart("all")}
              onExit={exit}
            />
          </div>
        ) : card ? (
          <>
            <StudyProgress index={index} total={total} answered={answered} className="mx-auto mt-6 max-w-2xl sm:mt-8" />

            <div className="flex flex-1 items-center justify-center py-6 sm:py-8">
              <div className="relative w-full max-w-2xl">
                <AnimatePresence mode="popLayout" initial={false} custom={direction}>
                  <motion.div
                    key={card.id}
                    custom={direction}
                    variants={{
                      enter: (d: number) => ({ opacity: 0, transform: `translateX(${d * 28}px)` }),
                      center: { opacity: 1, transform: "translateX(0px)" },
                      exit: (d: number) => ({ opacity: 0, transform: `translateX(${d * -28}px)` }),
                    }}
                    initial="enter"
                    animate="center"
                    exit="exit"
                    transition={{ duration: 0.2, ease: [0.23, 1, 0.32, 1] }}
                  >
                    <Flashcard
                      card={card}
                      flipped={flipped}
                      onFlip={() => setFlipped((f) => !f)}
                      status={results[card.id]}
                      className="h-[min(58dvh,440px)] min-h-[300px] w-full"
                    />
                  </motion.div>
                </AnimatePresence>
              </div>
            </div>

            <div className="mx-auto w-full max-w-2xl">
              <div className="grid grid-cols-[3rem_minmax(0,1fr)_minmax(0,1fr)_3rem] items-center gap-2 sm:gap-3">
                <Tooltip>
                  <TooltipTrigger asChild>
                    <Button variant="outline" size="icon-lg" onClick={() => go(-1)} disabled={index === 0} aria-label="Previous card" className="size-12 rounded-xl">
                      <ChevronLeft className="size-5" />
                    </Button>
                  </TooltipTrigger>
                  <TooltipContent>Previous <Kbd className="ml-1 h-4 border-background/20 bg-transparent text-background/70">←</Kbd></TooltipContent>
                </Tooltip>

                <Button
                  size="xl"
                  variant="outline"
                  onClick={() => mark("practice")}
                  className="min-w-0 px-3 text-sm border-warning/30 text-warning hover:border-warning/50 hover:bg-warning-soft sm:px-5 sm:text-[0.9375rem]"
                >
                  <RotateCw data-icon="inline-start" className="hidden sm:block" />
                  <span>Need practice</span>
                  <Kbd className="ml-1 hidden border-warning/30 bg-transparent text-warning/80 sm:inline-flex">1</Kbd>
                </Button>
                <Button
                  size="xl"
                  variant="outline"
                  onClick={() => mark("known")}
                  className="min-w-0 px-3 text-sm border-success/30 text-success hover:border-success/50 hover:bg-success-soft sm:px-5 sm:text-[0.9375rem]"
                >
                  <ThumbsUp data-icon="inline-start" className="hidden sm:block" />
                  <span>Know it</span>
                  <Kbd className="ml-1 hidden border-success/30 bg-transparent text-success/80 sm:inline-flex">2</Kbd>
                </Button>

                <Tooltip>
                  <TooltipTrigger asChild>
                    <Button variant="outline" size="icon-lg" onClick={() => go(1)} aria-label={index === total - 1 ? "Finish session" : "Next card"} className="size-12 rounded-xl">
                      <ChevronRight className="size-5" />
                    </Button>
                  </TooltipTrigger>
                  <TooltipContent>
                    {index === total - 1 ? "Finish" : "Next"} <Kbd className="ml-1 h-4 border-background/20 bg-transparent text-background/70">→</Kbd>
                  </TooltipContent>
                </Tooltip>
              </div>
              <p className="mt-4 hidden text-center text-xs text-muted-foreground sm:block">
                <Kbd>Space</Kbd> to flip · <Kbd>←</Kbd> <Kbd>→</Kbd> to navigate · <Kbd>1</Kbd> <Kbd>2</Kbd> to rate
              </p>
            </div>
          </>
        ) : (
          <div className="flex flex-1 items-center">
            <EmptyState
              className="w-full"
              icon={FileQuestion}
              title="This deck has no cards"
              description="Add some flashcards to this deck before studying it."
              actions={
                <Button asChild variant="outline">
                  <Link to={`/decks/${deck.id}`}>Open deck</Link>
                </Button>
              }
            />
          </div>
        )}
      </main>

      <ShortcutsDialog open={shortcutsOpen} onOpenChange={setShortcutsOpen} />
    </div>
  )
}

export function StudySessionPage() {
  const { id } = useParams()
  const [params] = useSearchParams()
  const { deck, status } = useDeck(id)

  if (status === "loading") {
    return (
      <div className="flex min-h-dvh items-center justify-center" aria-busy="true">
        <Loader2 className="size-5 animate-spin text-muted-foreground" />
      </div>
    )
  }

  if (!deck) {
    return (
      <div className="flex min-h-dvh items-center justify-center p-6">
        <EmptyState
          className="w-full max-w-lg"
          icon={FileQuestion}
          title="Deck not found"
          description="This deck may have been deleted, or the link is incorrect."
          actions={
            <Button asChild variant="outline">
              <Link to="/study">
                <ArrowLeft data-icon="inline-start" /> Choose another deck
              </Link>
            </Button>
          }
        />
      </div>
    )
  }

  return <StudySession key={deck.id} deck={deck} initialMode={params.get("mode") === "practice" ? "practice" : "all"} />
}
