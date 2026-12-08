import { useState, type ComponentProps, type ReactNode } from "react"
import { AlertCircle, Eye, EyeOff } from "lucide-react"
import { Logo } from "@/components/brand/logo"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { cn } from "@/lib/utils"

/** The centred card shared by the sign-in and sign-up pages. */
export function AuthLayout({
  title,
  description,
  children,
  footer,
}: {
  title: string
  description: ReactNode
  children: ReactNode
  footer?: ReactNode
}) {
  return (
    <div className="relative flex min-h-dvh flex-col items-center justify-center overflow-hidden px-4 py-12">
      {/* Soft brand glow behind the card. */}
      <div
        aria-hidden
        className="pointer-events-none absolute inset-x-0 top-0 -z-10 h-[420px] bg-[radial-gradient(60%_60%_at_50%_0%,var(--primary-soft),transparent)]"
      />
      <main className="animate-in fade-in-0 slide-in-from-bottom-1.5 w-full max-w-[400px] duration-300 ease-[var(--ease-out)]">
        <Logo className="mb-8 flex justify-center" markClassName="size-8" />
        <div className="rounded-2xl border bg-card p-6 shadow-sm sm:p-8">
          <h1 className="text-xl font-semibold tracking-[-0.02em]">{title}</h1>
          <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">{description}</p>
          <div className="mt-6">{children}</div>
        </div>
        {footer && <p className="mt-6 text-center text-sm text-muted-foreground">{footer}</p>}
      </main>
    </div>
  )
}

export function FormAlert({ children, tone = "error" }: { children: ReactNode; tone?: "error" | "info" }) {
  return (
    <div
      role={tone === "error" ? "alert" : "status"}
      className={cn(
        "mb-5 flex gap-2.5 rounded-xl border px-3.5 py-3 text-[13px] leading-snug",
        tone === "error"
          ? "border-destructive/25 bg-destructive/6 text-destructive"
          : "border-primary/20 bg-primary-soft text-foreground",
      )}
    >
      <AlertCircle className={cn("mt-px size-4 shrink-0", tone === "info" && "text-primary")} />
      <div>{children}</div>
    </div>
  )
}

export function Field({
  id,
  label,
  error,
  hint,
  children,
}: {
  id: string
  label: string
  error?: string
  hint?: string
  children: ReactNode
}) {
  return (
    <div>
      <Label htmlFor={id} className="mb-2">
        {label}
      </Label>
      {children}
      {error ? (
        <p id={`${id}-error`} className="mt-1.5 text-[13px] text-destructive">
          {error}
        </p>
      ) : (
        hint && <p className="mt-1.5 text-[13px] text-muted-foreground">{hint}</p>
      )}
    </div>
  )
}

/** A password input with a show/hide toggle. */
export function PasswordInput({ className, ...props }: ComponentProps<typeof Input>) {
  const [visible, setVisible] = useState(false)
  return (
    <div className="relative">
      <Input {...props} type={visible ? "text" : "password"} className={cn("pr-10", className)} />
      <button
        type="button"
        onClick={() => setVisible((v) => !v)}
        aria-label={visible ? "Hide password" : "Show password"}
        aria-pressed={visible}
        className="absolute inset-y-0 right-0 flex w-10 items-center justify-center rounded-r-[10px] text-muted-foreground outline-none transition-colors hover:text-foreground focus-visible:text-foreground"
      >
        {visible ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
      </button>
    </div>
  )
}
