import { FileText } from "lucide-react"
import { cn } from "@/lib/utils"

/** "p. 3": the PDF page a card's answer comes from. Renders nothing for cards without one. */
export function PageRef({ page, className }: { page?: number | null; className?: string }) {
  if (!page) return null
  return (
    <span
      title={`From page ${page} of your PDF`}
      aria-label={`Source: page ${page}`}
      className={cn("tabular inline-flex shrink-0 items-center gap-1 text-xs text-muted-foreground", className)}
    >
      <FileText className="size-3" aria-hidden />
      p.&nbsp;{page}
    </span>
  )
}
