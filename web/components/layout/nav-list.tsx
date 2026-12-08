import { Link, useLocation } from "react-router-dom"
import { motion } from "motion/react"
import { cn } from "@/lib/utils"
import { NAV_ITEMS, isNavActive } from "./nav-items"

export function NavList({ onNavigate, layoutId = "nav-active" }: { onNavigate?: () => void; layoutId?: string }) {
  const { pathname } = useLocation()

  return (
    <nav aria-label="Main" className="flex flex-col gap-0.5">
      {NAV_ITEMS.map((item) => {
        const active = isNavActive(item, pathname)
        const Icon = item.icon
        return (
          <Link
            key={item.to}
            to={item.to}
            onClick={onNavigate}
            aria-current={active ? "page" : undefined}
            className={cn(
              "group relative flex h-9 items-center gap-3 rounded-lg px-3 text-sm font-medium outline-none transition-colors duration-150",
              "focus-visible:ring-3 focus-visible:ring-ring/25",
              active ? "text-foreground" : "text-muted-foreground hover:bg-accent/70 hover:text-foreground",
            )}
          >
            {active && (
              <motion.span
                layoutId={layoutId}
                className="absolute inset-0 rounded-lg bg-accent"
                transition={{ type: "spring", duration: 0.35, bounce: 0 }}
              />
            )}
            <Icon
              className={cn(
                "relative size-[18px] shrink-0 transition-colors",
                active ? "text-primary" : "text-muted-foreground group-hover:text-foreground",
              )}
              strokeWidth={1.75}
            />
            <span className="relative">{item.label}</span>
          </Link>
        )
      })}
    </nav>
  )
}
