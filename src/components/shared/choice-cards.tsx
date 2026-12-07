import { RadioGroup as RadioGroupPrimitive } from "radix-ui"
import { cn } from "@/lib/utils"

export interface ChoiceOption<T extends string> {
  value: T
  label: string
  description: string
}

interface ChoiceCardsProps<T extends string> {
  value: T
  onChange(value: T): void
  options: ChoiceOption<T>[]
  "aria-label": string
  className?: string
}

/** Vertical list of radio options with descriptions; the whole row is the hit target. */
export function ChoiceCards<T extends string>({ value, onChange, options, className, ...rest }: ChoiceCardsProps<T>) {
  return (
    <RadioGroupPrimitive.Root
      value={value}
      onValueChange={(v) => onChange(v as T)}
      aria-label={rest["aria-label"]}
      className={cn("flex flex-col gap-2", className)}
    >
      {options.map((o) => (
        <RadioGroupPrimitive.Item
          key={o.value}
          value={o.value}
          className={cn(
            "group flex w-full items-start gap-3 rounded-xl border bg-card px-3.5 py-3 text-left outline-none",
            "transition-[border-color,background-color,box-shadow] duration-150",
            "hover:bg-accent/50 focus-visible:ring-3 focus-visible:ring-ring/25",
            "data-[state=checked]:border-primary/60 data-[state=checked]:bg-primary-soft/60 data-[state=checked]:shadow-[0_0_0_1px_var(--primary)_inset]",
          )}
        >
          <span
            className={cn(
              "mt-0.5 flex size-4 shrink-0 items-center justify-center rounded-full border border-input bg-card transition-colors",
              "group-data-[state=checked]:border-primary group-data-[state=checked]:bg-primary",
            )}
            aria-hidden
          >
            <span className="size-1.5 scale-0 rounded-full bg-white transition-transform duration-150 group-data-[state=checked]:scale-100" />
          </span>
          <span className="min-w-0">
            <span className="block text-sm font-medium">{o.label}</span>
            <span className="mt-0.5 block text-[13px] leading-snug text-muted-foreground">{o.description}</span>
          </span>
        </RadioGroupPrimitive.Item>
      ))}
    </RadioGroupPrimitive.Root>
  )
}
