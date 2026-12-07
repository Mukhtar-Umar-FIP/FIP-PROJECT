import { BookOpen, GraduationCap, LayoutGrid, Settings, Sparkles, type LucideIcon } from "lucide-react"

export interface NavItem {
  label: string
  to: string
  icon: LucideIcon
  /** Paths that should also mark this item active. */
  match?: string[]
}

export const NAV_ITEMS: NavItem[] = [
  { label: "Dashboard", to: "/", icon: LayoutGrid },
  { label: "Create Flashcards", to: "/create", icon: Sparkles },
  { label: "My Decks", to: "/decks", icon: BookOpen },
  { label: "Study Mode", to: "/study", icon: GraduationCap },
  { label: "Settings", to: "/settings", icon: Settings },
]

export function isNavActive(item: NavItem, pathname: string) {
  if (item.to === "/") return pathname === "/"
  return pathname === item.to || pathname.startsWith(`${item.to}/`)
}
