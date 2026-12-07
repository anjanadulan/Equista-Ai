// CSV for the analytics export. Pure, so the tests can import it directly.
// Long format: one measure per row, so every value has its section, item and measure.

import { SMALL_CELL_LABEL, type AnalyticsSummary, type Cell } from "./model"

export const CSV_HEADER = ["section", "item", "measure", "value"] as const

const FORMULA_TRIGGER = /^[=+\-@\t\r]/

// Text that a spreadsheet would read as a formula gets a leading apostrophe, which spreadsheet
// apps show as text. Category and zone names are admin-entered, so they need this guard.
export function guardFormula(text: string) {
  return FORMULA_TRIGGER.test(text) ? `'${text}` : text
}

export function escapeCsvField(value: string | number | null) {
  if (value === null) return ""
  if (typeof value === "number") {
    if (!Number.isFinite(value)) return ""
    return String(value)
  }
  const safe = guardFormula(value)
  return /[",\r\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe
}

export function csvLine(fields: readonly (string | number | null)[]) {
  return fields.map(escapeCsvField).join(",")
}

type Field = string | number | null

// Counts show as numbers, or "<3" when suppressed. Statistics show "n/a" when unavailable.
function cellValue(cell: Cell): Field {
  return cell === null ? SMALL_CELL_LABEL : cell
}

function statValue(value: number | null): Field {
  return value === null ? "n/a" : value
}

export function analyticsCsvRows(summary: AnalyticsSummary): Field[][] {
  const rows: Field[][] = [[...CSV_HEADER]]
  const add = (section: string, item: string, measure: string, value: Field) =>
    rows.push([section, item, measure, value])

  add("range", "from", "date", summary.range.from)
  add("range", "to", "date", summary.range.to)
  add("range", "time_zone", "text", summary.range.timeZone)
  add("range", "generated_at", "utc", summary.generatedAt)

  const { totals } = summary
  add("totals", "all", "reports", totals.reports)
  add("totals", "all", "lost", totals.lost)
  add("totals", "all", "found", totals.found)
  add("totals", "all", "returned", totals.returned)
  add("totals", "all", "return_rate", statValue(totals.returnRate))
  add("totals", "all", "median_hours", statValue(totals.medianHours))
  add("totals", "all", "p90_hours", statValue(totals.p90Hours))

  // Every text field passes through escapeCsvField, which applies the formula guard.
  for (const row of summary.categories) {
    add("category", row.name, "lost", cellValue(row.lost))
    add("category", row.name, "found", cellValue(row.found))
    add("category", row.name, "total", cellValue(row.total))
  }
  for (const row of summary.zones) {
    add("zone", row.name, "lost", cellValue(row.lost))
  }
  for (const row of summary.trend) {
    add("trend", row.week, "lost", cellValue(row.lost))
    add("trend", row.week, "found", cellValue(row.found))
    add("trend", row.week, "returned", cellValue(row.returned))
  }

  const { funnel, matching, open } = summary
  add("funnel", "submitted", "claims", cellValue(funnel.submitted))
  add("funnel", "approved", "claims", cellValue(funnel.approved))
  add("funnel", "handed_over", "claims", cellValue(funnel.handedOver))
  add("funnel", "rejected", "claims", cellValue(funnel.rejected))
  add("funnel", "withdrawn", "claims", cellValue(funnel.withdrawn))

  add("matching", "suggestions", "published", cellValue(matching.suggestions))
  add("matching", "returns", "count", matching.returns)
  add("matching", "returns_after_suggestion", "count", cellValue(matching.returnsAfterSuggestion))
  add("matching", "returns_after_suggestion", "share", statValue(matching.share))

  add("open", "lost", "over_30_days", cellValue(open.lostOver30Days))
  add("open", "found", "over_30_days", cellValue(open.foundOver30Days))
  add("open", "claims_pending", "over_30_days", cellValue(open.pendingClaimsOver30Days))

  return rows
}

export function buildAnalyticsCsv(summary: AnalyticsSummary) {
  // RFC 4180 line endings.
  return analyticsCsvRows(summary).map(csvLine).join("\r\n") + "\r\n"
}
