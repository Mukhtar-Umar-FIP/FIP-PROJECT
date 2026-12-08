import { useEffect, useRef, useState } from "react"
import { Controller, useForm } from "react-hook-form"
import { zodResolver } from "@hookform/resolvers/zod"
import { z } from "zod"
import { AlertCircle, Sparkles, Wand2 } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { ChoiceCards } from "@/components/shared/choice-cards"
import { Kbd } from "@/components/shared/kbd"
import { SegmentedControl } from "@/components/shared/segmented-control"
import { api } from "@/services"
import { formatNumber } from "@/lib/format"
import { SAMPLE_DECK, SAMPLE_NOTES } from "@/lib/sample-notes"
import { cn } from "@/lib/utils"
import type { CardCount } from "@/types"
import { FileUpload, type FileStatus } from "./file-upload"
import { CARD_TYPE_OPTIONS, COUNT_OPTIONS, DIFFICULTY_OPTIONS } from "./options"

export const MIN_MATERIAL_LENGTH = 80
const MAX_NOTES_LENGTH = 50_000

const schema = z
  .object({
    title: z.string().trim().min(1, "Give your deck a title.").max(80, "Keep the title under 80 characters."),
    subject: z
      .string()
      .trim()
      .min(1, "Add a subject or topic, for example “Biology”.")
      .max(40, "Keep the subject under 40 characters."),
    notes: z.string().max(MAX_NOTES_LENGTH, `Notes are limited to ${formatNumber(MAX_NOTES_LENGTH)} characters.`),
    fileText: z.string(),
    fileUnreadable: z.boolean(),
    count: z.enum(["5", "10", "15", "20"]),
    difficulty: z.enum(["easy", "medium", "hard"]),
    cardType: z.enum(["qa", "definitions", "mixed"]),
  })
  .superRefine((v, ctx) => {
    const notes = v.notes.trim()
    const total = notes.length + v.fileText.length
    if (total >= MIN_MATERIAL_LENGTH) return
    let message: string
    if (!notes && v.fileUnreadable) {
      message = "We couldn't read text from that PDF in preview mode. Paste the text from it into the box above."
    } else if (!notes && !v.fileText) {
      message = "Add your learning material — paste your notes above or upload a PDF or TXT file."
    } else {
      message = `That's a little short. Add at least a few sentences (${MIN_MATERIAL_LENGTH}+ characters) so there's enough to build flashcards from.`
    }
    ctx.addIssue({ code: "custom", path: ["notes"], message })
  })

export type GeneratorFormValues = z.infer<typeof schema>

export interface GeneratorSubmission {
  title: string
  subject: string
  text: string
  count: CardCount
  difficulty: GeneratorFormValues["difficulty"]
  cardType: GeneratorFormValues["cardType"]
}

interface FlashcardGeneratorFormProps {
  defaultValues: GeneratorFormValues
  /** Persisted file selection so returning from the review step keeps it. */
  file: File | null
  onFileChange(file: File | null): void
  loadSample?: boolean
  onValuesChange?(values: GeneratorFormValues): void
  onSubmit(submission: GeneratorSubmission): void
}

function FieldError({ id, message }: { id: string; message?: string }) {
  if (!message) return null
  return (
    <p id={id} role="alert" className="mt-2 flex items-start gap-1.5 text-[13px] leading-snug text-destructive">
      <AlertCircle className="mt-px size-3.5 shrink-0" />
      {message}
    </p>
  )
}

function Section({ title, description, children }: { title: string; description?: string; children: React.ReactNode }) {
  return (
    <section className="rounded-2xl border bg-card p-5 shadow-sm sm:p-6">
      <div className="mb-5">
        <div>
          <h2 className="text-[15px] leading-6 font-semibold tracking-[-0.01em]">{title}</h2>
          {description && <p className="mt-0.5 text-[13px] text-muted-foreground">{description}</p>}
        </div>
      </div>
      {children}
    </section>
  )
}

export function FlashcardGeneratorForm({
  defaultValues,
  file,
  onFileChange,
  loadSample,
  onValuesChange,
  onSubmit,
}: FlashcardGeneratorFormProps) {
  const form = useForm<GeneratorFormValues>({
    resolver: zodResolver(schema),
    defaultValues,
    mode: "onSubmit",
    reValidateMode: "onChange",
  })
  const { register, handleSubmit, control, setValue, watch, formState, setFocus } = form
  const { errors, isSubmitted } = formState
  const [fileStatus, setFileStatus] = useState<FileStatus | null>(
    file ? (defaultValues.fileText ? { state: "ready", characters: defaultValues.fileText.length } : defaultValues.fileUnreadable ? { state: "unreadable" } : null) : null,
  )
  const readToken = useRef(0)

  const notes = watch("notes")
  const notesLength = notes.trim().length

  useEffect(() => {
    if (!onValuesChange) return
    const sub = watch((values) => onValuesChange(values as GeneratorFormValues))
    return () => sub.unsubscribe()
  }, [watch, onValuesChange])

  const fillSample = () => {
    const opts = { shouldValidate: isSubmitted, shouldDirty: true }
    if (!form.getValues("title").trim()) setValue("title", SAMPLE_DECK.title, opts)
    if (!form.getValues("subject").trim()) setValue("subject", SAMPLE_DECK.subject, opts)
    setValue("notes", SAMPLE_NOTES, opts)
  }

  useEffect(() => {
    if (loadSample) fillSample()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loadSample])

  const handleFile = async (next: File) => {
    const token = ++readToken.current
    onFileChange(next)
    setFileStatus({ state: "reading" })
    setValue("fileText", "")
    setValue("fileUnreadable", false)
    try {
      const result = await api.generation.extractText(next)
      if (token !== readToken.current) return
      setValue("fileText", result.text, { shouldValidate: isSubmitted })
      setValue("fileUnreadable", result.partial, { shouldValidate: isSubmitted })
      setFileStatus(result.partial ? { state: "unreadable" } : { state: "ready", characters: result.text.length })
      if (result.truncated) {
        toast("This document is very long", { description: "Only its first 200,000 characters will be used." })
      }
      if (!form.getValues("title").trim()) {
        setValue("title", next.name.replace(/\.(pdf|txt)$/i, "").replace(/[_-]+/g, " ").trim().slice(0, 80))
      }
    } catch (e) {
      if (token !== readToken.current) return
      // The server explains what's wrong (scanned PDF, password, unsupported type…).
      setFileStatus({ state: "error", message: e instanceof Error && e.message ? e.message : "Couldn't read this file." })
    }
  }

  const removeFile = () => {
    readToken.current++
    onFileChange(null)
    setFileStatus(null)
    setValue("fileText", "", { shouldValidate: isSubmitted })
    setValue("fileUnreadable", false, { shouldValidate: isSubmitted })
  }

  const reading = fileStatus?.state === "reading"

  const submit = handleSubmit(
    (v) => {
      const text = [v.notes.trim(), v.fileText].filter(Boolean).join("\n\n")
      onSubmit({
        title: v.title.trim(),
        subject: v.subject.trim(),
        text,
        count: Number(v.count) as CardCount,
        difficulty: v.difficulty,
        cardType: v.cardType,
      })
    },
    (errs) => {
      const order: (keyof GeneratorFormValues)[] = ["title", "subject", "notes"]
      const first = order.find((k) => errs[k])
      if (first) setFocus(first)
    },
  )

  return (
    <form
      noValidate
      onSubmit={submit}
      className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_340px] lg:gap-6"
    >
      <div className="flex min-w-0 flex-col gap-5">
        <Section title="Deck details" description="Name your deck so it's easy to find later.">
          <div className="grid gap-4 sm:grid-cols-[1.4fr_1fr]">
            <div>
              <Label htmlFor="title" className="mb-2">
                Deck title
              </Label>
              <Input
                id="title"
                placeholder="e.g. Cell Structure & Function"
                autoComplete="off"
                aria-invalid={!!errors.title}
                aria-describedby={errors.title ? "title-error" : undefined}
                {...register("title")}
              />
              <FieldError id="title-error" message={errors.title?.message} />
            </div>
            <div>
              <Label htmlFor="subject" className="mb-2">
                Subject or topic
              </Label>
              <Input
                id="subject"
                placeholder="e.g. Biology"
                autoComplete="off"
                aria-invalid={!!errors.subject}
                aria-describedby={errors.subject ? "subject-error" : undefined}
                {...register("subject")}
              />
              <FieldError id="subject-error" message={errors.subject?.message} />
            </div>
          </div>
        </Section>

        <Section title="Learning material" description="Paste lecture notes, a textbook excerpt or a study guide.">
          <div className="mb-2 flex items-center justify-between gap-3">
            <Label htmlFor="notes">Notes</Label>
            <button
              type="button"
              onClick={fillSample}
              className="flex items-center gap-1.5 rounded-md px-1.5 py-0.5 text-[13px] font-medium text-primary outline-none transition-colors hover:bg-primary-soft focus-visible:ring-3 focus-visible:ring-ring/25"
            >
              <Wand2 className="size-3.5" /> Use sample notes
            </button>
          </div>
          <Textarea
            id="notes"
            placeholder={"Paste your notes here…\n\nTip: notes with clear definitions — “Osmosis is the movement of water…” — make the best flashcards."}
            className="field-sizing-fixed min-h-56 resize-y sm:min-h-72"
            aria-invalid={!!errors.notes}
            aria-describedby={errors.notes ? "notes-error" : "notes-hint"}
            onKeyDown={(e) => {
              if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
                e.preventDefault()
                void submit()
              }
            }}
            {...register("notes")}
          />
          <div id="notes-hint" className="mt-2 flex items-center justify-between gap-3 text-xs text-muted-foreground">
            <span className="tabular">
              {formatNumber(notesLength)} characters
              {notesLength > 0 && notesLength < MIN_MATERIAL_LENGTH && ` · ${MIN_MATERIAL_LENGTH - notesLength} more needed`}
            </span>
            <span className="hidden items-center gap-1 sm:flex">
              <Kbd>Ctrl</Kbd>
              <Kbd>Enter</Kbd>
              <span className="ml-0.5">to generate</span>
            </span>
          </div>
          <FieldError id="notes-error" message={errors.notes?.message} />

          <div className="my-5 flex items-center gap-3 text-xs text-muted-foreground" aria-hidden>
            <span className="h-px flex-1 bg-border" />
            or upload a file
            <span className="h-px flex-1 bg-border" />
          </div>

          <FileUpload
            file={file}
            status={fileStatus}
            invalid={!!errors.notes && !notesLength}
            onSelect={handleFile}
            onRemove={removeFile}
            onReject={(message) => toast.error("File not added", { description: message })}
          />
        </Section>
      </div>

      <aside className="lg:sticky lg:top-8">
        <Section title="Generation settings">
          <div className="flex flex-col gap-6">
            <div>
              <Label className="mb-2.5">Number of flashcards</Label>
              <Controller
                control={control}
                name="count"
                render={({ field }) => (
                  <SegmentedControl aria-label="Number of flashcards" value={field.value} onChange={field.onChange} options={COUNT_OPTIONS} />
                )}
              />
            </div>
            <div>
              <Label className="mb-2.5">Difficulty</Label>
              <Controller
                control={control}
                name="difficulty"
                render={({ field }) => (
                  <>
                    <SegmentedControl aria-label="Difficulty" value={field.value} onChange={field.onChange} options={DIFFICULTY_OPTIONS} />
                    <p className="mt-2 text-xs text-muted-foreground">
                      {DIFFICULTY_OPTIONS.find((o) => o.value === field.value)?.description}
                    </p>
                  </>
                )}
              />
            </div>
            <div>
              <Label className="mb-2.5">Flashcard type</Label>
              <Controller
                control={control}
                name="cardType"
                render={({ field }) => (
                  <ChoiceCards aria-label="Flashcard type" value={field.value} onChange={field.onChange} options={CARD_TYPE_OPTIONS} />
                )}
              />
            </div>

            <div className="border-t pt-5">
              <Button type="submit" size="xl" className={cn("w-full")} disabled={reading}>
                <Sparkles data-icon="inline-start" />
                Generate Flashcards
              </Button>
              <p className="mt-2.5 text-center text-xs text-muted-foreground">
                {reading ? "Waiting for your file to finish reading…" : "You can review and edit every card before saving."}
              </p>
            </div>
          </div>
        </Section>
      </aside>
    </form>
  )
}
