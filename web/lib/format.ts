import type { CardType, Deck, Difficulty } from "@/types"

export function formatFileSize(bytes: number) {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(bytes < 10 * 1024 ? 1 : 0)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

const dateFmt = new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric", year: "numeric" })
const shortDateFmt = new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric" })

export function formatDate(iso: string) {
  const d = new Date(iso)
  return d.getFullYear() === new Date().getFullYear() ? shortDateFmt.format(d) : dateFmt.format(d)
}

export function formatRelative(iso: string | null) {
  if (!iso) return "Not studied yet"
  const diff = Date.now() - new Date(iso).getTime()
  const min = Math.round(diff / 60000)
  if (min < 1) return "Just now"
  if (min < 60) return `${min} min ago`
  const hours = Math.round(min / 60)
  if (hours < 24) return `${hours}h ago`
  const days = Math.round(hours / 24)
  if (days === 1) return "Yesterday"
  if (days < 7) return `${days} days ago`
  return formatDate(iso)
}

export function formatNumber(n: number) {
  return new Intl.NumberFormat().format(n)
}

export function pluralize(n: number, one: string, many = `${one}s`) {
  return `${formatNumber(n)} ${n === 1 ? one : many}`
}

export function greeting(date = new Date()) {
  const h = date.getHours()
  if (h < 5) return "Good evening"
  if (h < 12) return "Good morning"
  if (h < 18) return "Good afternoon"
  return "Good evening"
}

export function firstName(name: string) {
  return name.trim().split(/\s+/)[0] || "there"
}

export function initials(name: string) {
  return (
    name
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((p) => p[0]?.toUpperCase() ?? "")
      .join("") || "?"
  )
}

export interface DeckProgressSummary {
  known: number
  practice: number
  unseen: number
  total: number
  percent: number
}

export function deckProgress(deck: Deck): DeckProgressSummary {
  const total = deck.cards.length
  let known = 0
  let practice = 0
  for (const card of deck.cards) {
    const s = deck.progress.cardStatus[card.id]
    if (s === "known") known++
    else if (s === "practice") practice++
  }
  return { known, practice, unseen: total - known - practice, total, percent: total ? Math.round((known / total) * 100) : 0 }
}

export const DIFFICULTY_LABEL: Record<Difficulty, string> = { easy: "Easy", medium: "Medium", hard: "Hard" }
export const CARD_TYPE_LABEL: Record<CardType, string> = {
  qa: "Questions & Answers",
  definitions: "Definitions",
  mixed: "Mixed",
}
