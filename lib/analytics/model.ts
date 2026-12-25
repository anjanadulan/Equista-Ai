// Shapes returned by equista.analytics_summary. Safe for client and server code: no database
// access here. A cell is a count, or null when the group had fewer than three items.

export const SMALL_CELL_MINIMUM = 3
export const SMALL_CELL_LABEL = "<3"

export type Cell = number | null

export type AnalyticsSummary = {
  range: { from: string; to: string; timeZone: string }
  generatedAt: string
  totals: {
    reports: number
    lost: number
    found: number
    returned: number
    returnRate: number | null
    medianHours: number | null
    p90Hours: number | null
  }
  categories: { name: string; lost: Cell; found: Cell; total: Cell }[]
  zones: { name: string; lost: Cell }[]
  trend: { week: string; lost: Cell; found: Cell; returned: Cell }[]
  funnel: {
    submitted: Cell
    approved: Cell
    handedOver: Cell
    rejected: Cell
    withdrawn: Cell
  }
  matching: {
    suggestions: Cell
    returns: number
    returnsAfterSuggestion: Cell
    share: number | null
  }
  open: {
    lostOver30Days: Cell
    foundOver30Days: Cell
    pendingClaimsOver30Days: Cell
  }
}

export function formatCell(cell: Cell) {
  return cell === null ? SMALL_CELL_LABEL : cell.toLocaleString("en-GB")
}

/** The unit people would use: minutes below one hour, days from 48 hours. */
export function durationParts(hours: number) {
  if (hours < 1) return { unit: "minutes", number: Math.max(1, Math.round(hours * 60)) } as const
  if (hours < 48) return { unit: "hours", number: hours } as const
  return { unit: "days", number: hours / 24 } as const
}

export function formatPercent(ratio: number | null) {
  return ratio === null ? "n/a" : `${Math.round(ratio * 100)}%`
}

class SummaryShapeError extends Error {}

function fail(path: string): never {
  throw new SummaryShapeError(`Unexpected analytics payload at ${path}`)
}

function expectObject(value: unknown, path: string): Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) fail(path)
  return value as Record<string, unknown>
}

function expectArray(value: unknown, path: string): unknown[] {
  if (!Array.isArray(value)) fail(path)
  return value
}

function expectCount(value: unknown, path: string): number {
  if (typeof value !== "number" || !Number.isInteger(value) || value < 0) fail(path)
  return value
}

function expectCell(value: unknown, path: string): Cell {
  if (value === null) return null
  if (typeof value !== "number" || !Number.isInteger(value) || value < SMALL_CELL_MINIMUM) fail(path)
  return value
}

function expectNullableNumber(value: unknown, path: string): number | null {
  if (value === null) return null
  if (typeof value !== "number" || !Number.isFinite(value)) fail(path)
  return value
}

function expectText(value: unknown, path: string): string {
  if (typeof value !== "string") fail(path)
  return value
}

// Validates the database payload before the UI or CSV builder reads it. Rejecting an
// unexpected shape is safer than rendering a partly wrong report.
export function parseAnalyticsSummary(input: unknown): AnalyticsSummary {
  const root = expectObject(input, "root")
  const range = expectObject(root.range, "range")
  const totals = expectObject(root.totals, "totals")
  const funnel = expectObject(root.funnel, "funnel")
  const matching = expectObject(root.matching, "matching")
  const open = expectObject(root.open, "open")

  return {
    range: {
      from: expectText(range.from, "range.from"),
      to: expectText(range.to, "range.to"),
      timeZone: expectText(range.timeZone, "range.timeZone"),
    },
    generatedAt: expectText(root.generatedAt, "generatedAt"),
    totals: {
      reports: expectCount(totals.reports, "totals.reports"),
      lost: expectCount(totals.lost, "totals.lost"),
      found: expectCount(totals.found, "totals.found"),
      returned: expectCount(totals.returned, "totals.returned"),
      returnRate: expectNullableNumber(totals.returnRate, "totals.returnRate"),
      medianHours: expectNullableNumber(totals.medianHours, "totals.medianHours"),
      p90Hours: expectNullableNumber(totals.p90Hours, "totals.p90Hours"),
    },
    categories: expectArray(root.categories, "categories").map((item, index) => {
      const row = expectObject(item, `categories[${index}]`)
      return {
        name: expectText(row.name, `categories[${index}].name`),
        lost: expectCell(row.lost, `categories[${index}].lost`),
        found: expectCell(row.found, `categories[${index}].found`),
        total: expectCell(row.total, `categories[${index}].total`),
      }
    }),
    zones: expectArray(root.zones, "zones").map((item, index) => {
      const row = expectObject(item, `zones[${index}]`)
      return {
        name: expectText(row.name, `zones[${index}].name`),
        lost: expectCell(row.lost, `zones[${index}].lost`),
      }
    }),
    trend: expectArray(root.trend, "trend").map((item, index) => {
      const row = expectObject(item, `trend[${index}]`)
      return {
        week: expectText(row.week, `trend[${index}].week`),
        lost: expectCell(row.lost, `trend[${index}].lost`),
        found: expectCell(row.found, `trend[${index}].found`),
        returned: expectCell(row.returned, `trend[${index}].returned`),
      }
    }),
    funnel: {
      submitted: expectCell(funnel.submitted, "funnel.submitted"),
      approved: expectCell(funnel.approved, "funnel.approved"),
      handedOver: expectCell(funnel.handedOver, "funnel.handedOver"),
      rejected: expectCell(funnel.rejected, "funnel.rejected"),
      withdrawn: expectCell(funnel.withdrawn, "funnel.withdrawn"),
    },
    matching: {
      suggestions: expectCell(matching.suggestions, "matching.suggestions"),
      returns: expectCount(matching.returns, "matching.returns"),
      returnsAfterSuggestion: expectCell(matching.returnsAfterSuggestion, "matching.returnsAfterSuggestion"),
      share: expectNullableNumber(matching.share, "matching.share"),
    },
    open: {
      lostOver30Days: expectCell(open.lostOver30Days, "open.lostOver30Days"),
      foundOver30Days: expectCell(open.foundOver30Days, "open.foundOver30Days"),
      pendingClaimsOver30Days: expectCell(open.pendingClaimsOver30Days, "open.pendingClaimsOver30Days"),
    },
  }
}
