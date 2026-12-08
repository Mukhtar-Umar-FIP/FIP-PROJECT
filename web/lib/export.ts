import { DIFFICULTY_LABEL } from "@/lib/format"
import type { CardStatus, Deck } from "@/types"

const STATUS_LABEL: Record<CardStatus, string> = { known: "Know it", practice: "Need practice" }

/** One spreadsheet cell. Quotes are escaped, and text that a spreadsheet would run as a formula is neutralised. */
function cell(value: string) {
  const plainNumber = /^[+-]?\d[\d.,]*$/.test(value)
  const safe = !plainNumber && /^[=+\-@\t\r]/.test(value) ? `'${value}` : value
  return `"${safe.replace(/"/g, '""')}"`
}

/** All decks as a CSV spreadsheet: one row per flashcard. Opens in Excel, Google Sheets and Numbers. */
export function decksToSpreadsheet(decks: Deck[]) {
  const rows = [["Deck", "Subject", "Question", "Answer", "Topic", "Source page", "Difficulty", "Your progress"]]
  for (const deck of decks) {
    for (const card of deck.cards) {
      const status = deck.progress.cardStatus[card.id]
      rows.push([
        deck.title,
        deck.subject,
        card.question,
        card.answer,
        card.topic,
        card.sourcePage ? String(card.sourcePage) : "",
        DIFFICULTY_LABEL[card.difficulty],
        status ? STATUS_LABEL[status] : "Not studied yet",
      ])
    }
  }
  // The BOM makes Excel read the file as UTF-8, so accents and symbols display correctly.
  return "﻿" + rows.map((row) => row.map(cell).join(",")).join("\r\n")
}

export function downloadFile(content: string, filename: string, type: string) {
  const url = URL.createObjectURL(new Blob([content], { type }))
  const a = document.createElement("a")
  a.href = url
  a.download = filename
  a.click()
  URL.revokeObjectURL(url)
}
