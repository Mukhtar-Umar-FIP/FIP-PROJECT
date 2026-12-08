import { useMemo, useState } from "react"
import { Link, useBlocker, useNavigate, useParams } from "react-router-dom"
import { ArrowLeft, Check, FileQuestion, GraduationCap, Loader2, MoreHorizontal, Pencil, RotateCcw, Trash2 } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Skeleton } from "@/components/ui/skeleton"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { FlashcardEditorList, isCardIncomplete } from "@/components/create/flashcard-editor"
import { DeckProgress } from "@/components/decks/deck-progress"
import { ConfirmDialog } from "@/components/shared/confirm-dialog"
import { DifficultyBadge } from "@/components/shared/difficulty-badge"
import { PageRef } from "@/components/shared/page-ref"
import { EmptyState } from "@/components/shared/empty-state"
import { useDecks, useDeck } from "@/hooks/use-decks"
import { CARD_TYPE_LABEL, deckProgress, formatDate, formatRelative, pluralize } from "@/lib/format"
import { cn } from "@/lib/utils"
import type { CardStatus, Deck, Flashcard } from "@/types"

type CardFilter = "all" | "practice" | "known" | "unseen"

const FILTERS: { value: CardFilter; label: string }[] = [
  { value: "all", label: "All" },
  { value: "practice", label: "Need practice" },
  { value: "known", label: "Known" },
  { value: "unseen", label: "Not studied" },
]

function StatusDot({ status }: { status?: CardStatus }) {
  return (
    <span
      className={cn(
        "size-2 shrink-0 rounded-full",
        status === "known" ? "bg-success" : status === "practice" ? "bg-warning" : "bg-border",
      )}
      title={status === "known" ? "Known" : status === "practice" ? "Needs practice" : "Not studied"}
    />
  )
}

function CardRow({ card, index, status }: { card: Flashcard; index: number; status?: CardStatus }) {
  return (
    <li className="grid gap-3 px-4 py-4 sm:px-5 md:grid-cols-[2rem_1fr_1fr] md:gap-6">
      <span className="tabular hidden pt-0.5 text-[13px] font-medium text-muted-foreground md:block">
        {String(index + 1).padStart(2, "0")}
      </span>
      <div className="min-w-0">
        <div className="mb-1.5 flex items-center gap-2 text-xs text-muted-foreground md:hidden">
          <span className="tabular font-medium">{String(index + 1).padStart(2, "0")}</span>
          <StatusDot status={status} />
          <span className="truncate">{card.topic}</span>
          <PageRef page={card.sourcePage} />
        </div>
        <p className="text-sm leading-relaxed font-medium text-pretty">{card.question}</p>
        <div className="mt-2 hidden items-center gap-2.5 text-xs text-muted-foreground md:flex">
          <StatusDot status={status} />
          <span className="truncate">{card.topic}</span>
          <span aria-hidden>·</span>
          <DifficultyBadge difficulty={card.difficulty} />
          {card.sourcePage ? <PageRef page={card.sourcePage} /> : null}
        </div>
      </div>
      <p className="text-sm leading-relaxed text-pretty text-muted-foreground">{card.answer}</p>
    </li>
  )
}

function DeckEditor({ deck, onDone }: { deck: Deck; onDone(): void }) {
  const { updateDeck } = useDecks()
  const [title, setTitle] = useState(deck.title)
  const [subject, setSubject] = useState(deck.subject)
  const [cards, setCards] = useState(deck.cards)
  const [showErrors, setShowErrors] = useState(false)
  const [focusId, setFocusId] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const dirty = title !== deck.title || subject !== deck.subject || cards !== deck.cards
  const [done, setDone] = useState(false)

  const blocker = useBlocker(({ currentLocation, nextLocation }) => dirty && !done && currentLocation.pathname !== nextLocation.pathname)

  const save = async () => {
    const incomplete = cards.filter(isCardIncomplete)
    if (!title.trim() || !subject.trim() || incomplete.length) {
      setShowErrors(true)
      toast.error(
        !title.trim() || !subject.trim()
          ? "Your deck needs a title and subject"
          : `${pluralize(incomplete.length, "card")} ${incomplete.length === 1 ? "is" : "are"} missing a question or answer`,
      )
      return
    }
    setSaving(true)
    try {
      await updateDeck(deck.id, {
        title: title.trim(),
        subject: subject.trim(),
        cards: cards.map((c) => ({ ...c, question: c.question.trim(), answer: c.answer.trim(), topic: c.topic.trim() || subject.trim() })),
      })
      setDone(true)
      toast.success("Changes saved")
      onDone()
    } catch (e) {
      toast.error("Couldn't save changes", { description: e instanceof Error ? e.message : undefined })
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="animate-in fade-in-0 duration-200">
      <div className="sticky top-14 z-30 -mx-4 mb-6 flex items-center gap-3 border-b bg-background/85 px-4 py-3 backdrop-blur-md sm:-mx-6 sm:px-6 lg:top-0 lg:-mx-10 lg:px-10">
        <p className="min-w-0 flex-1 truncate text-sm font-medium">
          Editing deck <span className="text-muted-foreground">· {pluralize(cards.length, "card")}</span>
        </p>
        <Button variant="ghost" onClick={onDone} disabled={saving}>
          Cancel
        </Button>
        <Button onClick={save} disabled={saving || !dirty}>
          {saving ? <Loader2 className="animate-spin" data-icon="inline-start" /> : <Check data-icon="inline-start" />}
          Save changes
        </Button>
      </div>

      <div className="mb-6 grid gap-4 rounded-2xl border bg-card p-5 shadow-sm sm:grid-cols-[1.4fr_1fr] sm:p-6">
        <div>
          <Label htmlFor="edit-title" className="mb-2">
            Deck title
          </Label>
          <Input id="edit-title" value={title} maxLength={80} onChange={(e) => setTitle(e.target.value)} aria-invalid={showErrors && !title.trim()} />
        </div>
        <div>
          <Label htmlFor="edit-subject" className="mb-2">
            Subject
          </Label>
          <Input id="edit-subject" value={subject} maxLength={40} onChange={(e) => setSubject(e.target.value)} aria-invalid={showErrors && !subject.trim()} />
        </div>
      </div>

      <FlashcardEditorList
        cards={cards}
        onChange={setCards}
        defaultDifficulty={deck.difficulty}
        defaultTopic={subject}
        showErrors={showErrors}
        focusId={focusId}
        onAdd={setFocusId}
      />

      <ConfirmDialog
        open={blocker.state === "blocked"}
        onOpenChange={(open) => !open && blocker.state === "blocked" && blocker.reset()}
        title="Discard unsaved changes?"
        description="You've edited this deck. Leaving now will discard those changes."
        confirmLabel="Discard changes"
        cancelLabel="Keep editing"
        destructive
        onConfirm={() => {
          if (blocker.state === "blocked") blocker.proceed()
        }}
      />
    </div>
  )
}

export function DeckDetailPage() {
  const { id } = useParams()
  const { deck, status } = useDeck(id)
  const { deleteDeck, resetProgress } = useDecks()
  const navigate = useNavigate()
  const [editing, setEditing] = useState(false)
  const [filter, setFilter] = useState<CardFilter>("all")
  const [deleteOpen, setDeleteOpen] = useState(false)
  const [resetOpen, setResetOpen] = useState(false)

  const visibleCards = useMemo(() => {
    if (!deck) return []
    return deck.cards
      .map((card, index) => ({ card, index, status: deck.progress.cardStatus[card.id] }))
      .filter(({ status: s }) => filter === "all" || (filter === "unseen" ? !s : s === filter))
  }, [deck, filter])

  if (status === "loading") {
    return (
      <div aria-busy="true">
        <Skeleton className="h-4 w-24" />
        <Skeleton className="mt-8 h-8 w-80" />
        <Skeleton className="mt-3 h-4 w-60" />
        <Skeleton className="mt-10 h-24 w-full rounded-2xl" />
        <Skeleton className="mt-6 h-64 w-full rounded-2xl" />
      </div>
    )
  }

  if (!deck) {
    return (
      <EmptyState
        icon={FileQuestion}
        title="Deck not found"
        description="This deck may have been deleted, or the link is incorrect."
        actions={
          <Button asChild variant="outline">
            <Link to="/decks">
              <ArrowLeft data-icon="inline-start" /> Back to My decks
            </Link>
          </Button>
        }
      />
    )
  }

  const p = deckProgress(deck)

  return (
    <>
      <Link
        to="/decks"
        className="-ml-1 inline-flex items-center gap-1.5 rounded-md px-1 py-0.5 text-[13px] font-medium text-muted-foreground outline-none transition-colors hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/25"
      >
        <ArrowLeft className="size-3.5" /> My decks
      </Link>

      {editing ? (
        <div className="mt-6">
          <DeckEditor deck={deck} onDone={() => setEditing(false)} />
        </div>
      ) : (
        <>
          <header className="mt-6 flex flex-col gap-5 md:flex-row md:items-end md:justify-between">
            <div className="min-w-0">
              <span className="inline-flex h-6 items-center rounded-md bg-primary-soft px-2 text-xs font-medium text-primary">{deck.subject}</span>
              <h1 className="mt-3 text-2xl font-semibold tracking-[-0.025em] text-balance sm:text-[28px] sm:leading-9">{deck.title}</h1>
              <p className="mt-2 text-[13px] text-muted-foreground">
                {pluralize(deck.cards.length, "card")} · {CARD_TYPE_LABEL[deck.cardType]} · Created {formatDate(deck.createdAt)} ·{" "}
                {deck.progress.lastStudiedAt ? `Last studied ${formatRelative(deck.progress.lastStudiedAt).toLowerCase()}` : "Not studied yet"}
              </p>
            </div>
            <div className="flex shrink-0 items-center gap-2">
              <Button variant="outline" onClick={() => setEditing(true)} className="flex-1 md:flex-none">
                <Pencil data-icon="inline-start" /> Edit cards
              </Button>
              <Button onClick={() => navigate(`/study/${deck.id}`)} className="flex-1 md:flex-none">
                <GraduationCap data-icon="inline-start" /> Study deck
              </Button>
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button variant="outline" size="icon" aria-label="More actions">
                    <MoreHorizontal />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                  <DropdownMenuItem onSelect={() => setResetOpen(true)} disabled={p.known + p.practice === 0}>
                    <RotateCcw /> Reset progress
                  </DropdownMenuItem>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem variant="destructive" onSelect={() => setDeleteOpen(true)}>
                    <Trash2 /> Delete deck
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
          </header>

          <section className="mt-8 rounded-2xl border bg-card p-5 shadow-sm sm:p-6" aria-label="Study progress">
            <div className="mb-4 flex flex-wrap items-baseline justify-between gap-2">
              <h2 className="text-[15px] font-semibold tracking-[-0.01em]">Progress</h2>
              <span className="tabular text-[13px] text-muted-foreground">
                {pluralize(deck.progress.sessions, "session")} · {pluralize(deck.progress.reviews, "review")}
              </span>
            </div>
            <DeckProgress deck={deck} showLabel={false} className="mb-5" />
            <dl className="grid grid-cols-3 gap-4 text-sm">
              {[
                { label: "Known", value: p.known, dot: "bg-success" },
                { label: "Need practice", value: p.practice, dot: "bg-warning" },
                { label: "Not studied", value: p.unseen, dot: "bg-border" },
              ].map((s) => (
                <div key={s.label}>
                  <dt className="flex items-center gap-1.5 text-xs text-muted-foreground">
                    <span className={cn("size-2 rounded-full", s.dot)} /> {s.label}
                  </dt>
                  <dd className="tabular mt-1 text-xl font-semibold tracking-[-0.02em]">{s.value}</dd>
                </div>
              ))}
            </dl>
          </section>

          <section className="mt-8" aria-labelledby="cards-heading">
            <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <h2 id="cards-heading" className="text-[15px] font-semibold tracking-[-0.01em]">
                Flashcards
              </h2>
              <div className="scrollbar-thin -mx-4 flex gap-1 overflow-x-auto px-4 sm:mx-0 sm:px-0" role="tablist" aria-label="Filter cards">
                {FILTERS.map((f) => {
                  const count =
                    f.value === "all" ? p.total : f.value === "known" ? p.known : f.value === "practice" ? p.practice : p.unseen
                  return (
                    <button
                      key={f.value}
                      role="tab"
                      aria-selected={filter === f.value}
                      onClick={() => setFilter(f.value)}
                      className={cn(
                        "flex h-8 shrink-0 items-center gap-1.5 rounded-full px-3 text-[13px] font-medium outline-none transition-colors duration-150 focus-visible:ring-3 focus-visible:ring-ring/25",
                        filter === f.value ? "bg-foreground text-background" : "text-muted-foreground hover:bg-accent hover:text-foreground",
                      )}
                    >
                      {f.label}
                      <span className={cn("tabular text-xs", filter === f.value ? "text-background/70" : "text-muted-foreground/80")}>{count}</span>
                    </button>
                  )
                })}
              </div>
            </div>

            {visibleCards.length ? (
              <ol className="divide-y rounded-2xl border bg-card shadow-sm">
                {visibleCards.map(({ card, index, status: s }) => (
                  <CardRow key={card.id} card={card} index={index} status={s} />
                ))}
              </ol>
            ) : (
              <p className="rounded-2xl border border-dashed px-6 py-10 text-center text-sm text-muted-foreground">
                {filter === "practice"
                  ? "No cards need practice right now."
                  : filter === "known"
                    ? "You haven't marked any cards as known yet."
                    : "You've studied every card in this deck."}
              </p>
            )}
          </section>
        </>
      )}

      <ConfirmDialog
        open={deleteOpen}
        onOpenChange={setDeleteOpen}
        title={`Delete “${deck.title}”?`}
        description={`This permanently removes the deck, its ${deck.cards.length} flashcards and your study progress.`}
        confirmLabel="Delete deck"
        destructive
        onConfirm={async () => {
          // Leave first so the page never renders the now-missing deck.
          navigate("/decks")
          try {
            await deleteDeck(deck.id)
            toast.success("Deck deleted", { description: deck.title })
          } catch {
            toast.error("Couldn't delete the deck. Please try again.")
          }
        }}
      />
      <ConfirmDialog
        open={resetOpen}
        onOpenChange={setResetOpen}
        title="Reset study progress?"
        description="All cards will be marked as not studied. Your review history counts are kept."
        confirmLabel="Reset progress"
        onConfirm={async () => {
          await resetProgress(deck.id)
          toast.success("Progress reset")
        }}
      />
    </>
  )
}
