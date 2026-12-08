import { useRef, useState, type DragEvent } from "react"
import { AnimatePresence, motion } from "motion/react"
import { AlertCircle, CheckCircle2, FileText, Loader2, UploadCloud, X } from "lucide-react"
import { Button } from "@/components/ui/button"
import { formatFileSize, formatNumber } from "@/lib/format"
import { cn } from "@/lib/utils"

export const ACCEPTED_TYPES = [".pdf", ".txt"]
export const MAX_FILE_SIZE = 10 * 1024 * 1024

export type FileStatus =
  | { state: "reading" }
  | { state: "ready"; characters: number }
  | { state: "unreadable" }
  | { state: "error"; message: string }

interface FileUploadProps {
  file: File | null
  status: FileStatus | null
  onSelect(file: File): void
  onRemove(): void
  onReject(message: string): void
  invalid?: boolean
  disabled?: boolean
}

export function validateFile(file: File): string | null {
  const name = file.name.toLowerCase()
  if (!ACCEPTED_TYPES.some((ext) => name.endsWith(ext))) return "Only PDF and TXT files are supported."
  if (file.size > MAX_FILE_SIZE) return `That file is ${formatFileSize(file.size)}. The limit is 10 MB.`
  if (file.size === 0) return "That file is empty."
  return null
}

function StatusLine({ status }: { status: FileStatus | null }) {
  if (!status) return null
  switch (status.state) {
    case "reading":
      return (
        <span className="flex items-center gap-1.5 text-muted-foreground">
          <Loader2 className="size-3.5 animate-spin" /> Reading file…
        </span>
      )
    case "ready":
      return (
        <span className="flex items-center gap-1.5 text-success">
          <CheckCircle2 className="size-3.5" /> {formatNumber(status.characters)} characters extracted
        </span>
      )
    case "unreadable":
      return (
        <span className="flex items-center gap-1.5 text-warning">
          <AlertCircle className="size-3.5" /> Text couldn't be read in preview — paste it above instead
        </span>
      )
    case "error":
      return (
        <span className="flex items-center gap-1.5 text-destructive">
          <AlertCircle className="size-3.5" /> {status.message}
        </span>
      )
  }
}

export function FileUpload({ file, status, onSelect, onRemove, onReject, invalid, disabled }: FileUploadProps) {
  const inputRef = useRef<HTMLInputElement>(null)
  const [dragging, setDragging] = useState(false)
  const depth = useRef(0)

  const accept = (incoming: File | undefined) => {
    if (!incoming) return
    const error = validateFile(incoming)
    if (error) onReject(error)
    else onSelect(incoming)
  }

  const onDrop = (e: DragEvent) => {
    e.preventDefault()
    depth.current = 0
    setDragging(false)
    if (disabled) return
    if (e.dataTransfer.files.length > 1) onReject("Please upload one file at a time.")
    accept(e.dataTransfer.files[0])
  }

  return (
    <div>
      <input
        ref={inputRef}
        type="file"
        accept={ACCEPTED_TYPES.join(",") + ",application/pdf,text/plain"}
        className="sr-only"
        tabIndex={-1}
        aria-hidden
        onChange={(e) => {
          accept(e.target.files?.[0])
          e.target.value = ""
        }}
      />

      <AnimatePresence mode="wait" initial={false}>
        {file ? (
          <motion.div
            key="file"
            initial={{ opacity: 0, scale: 0.98 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.98 }}
            transition={{ duration: 0.18, ease: [0.23, 1, 0.32, 1] }}
            className="flex items-center gap-3 rounded-xl border bg-card p-3 pr-2 shadow-xs"
          >
            <div className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-primary-soft text-primary">
              <FileText className="size-5" strokeWidth={1.75} />
            </div>
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-medium">{file.name}</p>
              <div className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground">
                <span className="tabular">{formatFileSize(file.size)}</span>
                <span aria-hidden>·</span>
                <StatusLine status={status} />
              </div>
            </div>
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              onClick={onRemove}
              disabled={disabled}
              aria-label={`Remove ${file.name}`}
              className="text-muted-foreground hover:text-foreground"
            >
              <X className="size-4" />
            </Button>
          </motion.div>
        ) : (
          <motion.button
            key="drop"
            type="button"
            disabled={disabled}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.15 }}
            onClick={() => inputRef.current?.click()}
            onDragEnter={(e) => {
              e.preventDefault()
              depth.current++
              setDragging(true)
            }}
            onDragOver={(e) => e.preventDefault()}
            onDragLeave={() => {
              depth.current--
              if (depth.current <= 0) setDragging(false)
            }}
            onDrop={onDrop}
            aria-describedby="file-upload-hint"
            className={cn(
              "flex w-full flex-col items-center justify-center gap-1 rounded-xl border border-dashed px-4 py-6 text-center outline-none",
              "transition-[background-color,border-color] duration-150 focus-visible:ring-3 focus-visible:ring-ring/25",
              dragging
                ? "border-primary bg-primary-soft"
                : invalid
                  ? "border-destructive/50 bg-card hover:bg-accent/60"
                  : "border-[color-mix(in_oklab,var(--border),var(--foreground)_10%)] bg-card hover:bg-accent/60",
            )}
          >
            <UploadCloud
              className={cn("mb-1 size-5 transition-colors", dragging ? "text-primary" : "text-muted-foreground")}
              strokeWidth={1.75}
            />
            <span className="text-sm font-medium">
              {dragging ? "Drop to upload" : (
                <>
                  Drop a file here or <span className="text-primary">browse</span>
                </>
              )}
            </span>
            <span id="file-upload-hint" className="text-xs text-muted-foreground">
              PDF or TXT, up to 10 MB
            </span>
          </motion.button>
        )}
      </AnimatePresence>
    </div>
  )
}
