import type { ReactNode } from "react"
import type { LucideIcon } from "lucide-react"
import { cn } from "@/lib/utils"

interface EmptyStateProps {
  icon?: LucideIcon
  /** Custom visual to replace the icon tile. */
  visual?: ReactNode
  title: string
  description: string
  actions?: ReactNode
  className?: string
}

export function EmptyState({ icon: Icon, visual, title, description, actions, className }: EmptyStateProps) {
  return (
    <div
      className={cn(
        "flex flex-col items-center rounded-2xl border border-dashed bg-card/60 px-6 py-14 text-center sm:py-16",
        className,
      )}
    >
      {visual ??
        (Icon && (
          <div className="mb-5 flex size-12 items-center justify-center rounded-xl border bg-card shadow-sm">
            <Icon className="size-5 text-primary" strokeWidth={1.75} />
          </div>
        ))}
      <h3 className="text-base font-semibold tracking-[-0.01em]">{title}</h3>
      <p className="mt-1.5 max-w-sm text-sm leading-relaxed text-muted-foreground">{description}</p>
      {actions && <div className="mt-6 flex flex-wrap items-center justify-center gap-2">{actions}</div>}
    </div>
  )
}
