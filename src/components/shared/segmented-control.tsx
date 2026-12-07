import { useId } from "react"
import { motion } from "motion/react"
import { ToggleGroup as ToggleGroupPrimitive } from "radix-ui"
import { cn } from "@/lib/utils"

export interface SegmentOption<T extends string> {
  value: T
  label: string
  description?: string
}

interface SegmentedControlProps<T extends string> {
  value: T
  onChange(value: T): void
  options: SegmentOption<T>[]
  "aria-label": string
  className?: string
  size?: "sm" | "default"
}

/** A single-choice segmented control with a sliding selection indicator. */
export function SegmentedControl<T extends string>({
  value,
  onChange,
  options,
  className,
  size = "default",
  ...rest
}: SegmentedControlProps<T>) {
  const id = useId()
  return (
    <ToggleGroupPrimitive.Root
      type="single"
      value={value}
      onValueChange={(v) => v && onChange(v as T)}
      aria-label={rest["aria-label"]}
      className={cn("flex w-full rounded-[10px] bg-muted p-1", className)}
    >
      {options.map((o) => {
        const active = o.value === value
        return (
          <ToggleGroupPrimitive.Item
            key={o.value}
            value={o.value}
            title={o.description}
            className={cn(
              "relative flex-1 rounded-[7px] px-2 text-sm font-medium outline-none transition-colors duration-150 focus-visible:ring-3 focus-visible:ring-ring/25",
              size === "sm" ? "h-7 text-[13px]" : "h-8",
              active ? "text-foreground" : "text-muted-foreground hover:text-foreground",
            )}
          >
            {active && (
              <motion.span
                layoutId={`seg-${id}`}
                className="absolute inset-0 rounded-[7px] bg-card shadow-[0_1px_2px_rgb(20_20_40/0.08),0_0_0_1px_rgb(20_20_40/0.04)] dark:bg-[#2c2c34]"
                transition={{ type: "spring", duration: 0.3, bounce: 0 }}
              />
            )}
            <span className="relative">{o.label}</span>
          </ToggleGroupPrimitive.Item>
        )
      })}
    </ToggleGroupPrimitive.Root>
  )
}
