import type { HiddenDetail } from "@/lib/ownership/model"

// Unsaved question ideas for the page after the form. They hold secret answers, so they stay
// in memory: a reload forgets them, and they are never put in the address or browser storage.
let remembered: { reportId: string; details: HiddenDetail[] } | null = null

export function rememberSuggestions(reportId: string, details: HiddenDetail[]) {
  remembered = { reportId, details }
}

export function suggestionsFor(reportId: string) {
  return remembered?.reportId === reportId ? remembered.details : []
}
