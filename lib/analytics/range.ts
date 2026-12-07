// Date ranges for the analytics page and export. Pure, so the tests can import it directly.
// Every date is a Colombo calendar date (YYYY-MM-DD), the same zone the SQL uses.

export const ANALYTICS_TIME_ZONE = "Asia/Colombo"
export const RANGE_PRESETS = ["30d", "semester", "all", "custom"] as const
export type RangePreset = (typeof RANGE_PRESETS)[number]

export type AnalyticsRange = {
  preset: RangePreset
  from: string
  to: string
  label: string
  filename: string
}

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/
const ALL_TIME_START = "2000-01-01"
const MAX_SPAN_DAYS = 36600

export function colomboToday(now = new Date()) {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: ANALYTICS_TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now)
  const part = (type: string) => parts.find((item) => item.type === type)?.value ?? ""
  return `${part("year")}-${part("month")}-${part("day")}`
}

function isoDate(value: string | null | undefined) {
  if (!value || !ISO_DATE.test(value)) return null
  const parsed = new Date(`${value}T00:00:00Z`)
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value
    ? value
    : null
}

export function addDays(date: string, days: number) {
  const shifted = new Date(`${date}T00:00:00Z`)
  shifted.setUTCDate(shifted.getUTCDate() + days)
  return shifted.toISOString().slice(0, 10)
}

function daysBetween(from: string, to: string) {
  return Math.round(
    (Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86400000
  )
}

function parsePreset(value: string | null | undefined): RangePreset | null {
  return RANGE_PRESETS.find((preset) => preset === value) ?? null
}

// Unknown or incomplete input falls back to the last 30 days rather than failing the page.
export function resolveRange(
  input: { range?: string | null; from?: string | null; to?: string | null },
  today = colomboToday()
): AnalyticsRange {
  const preset = parsePreset(input.range) ?? "30d"
  if (preset === "custom") {
    const from = isoDate(input.from)
    const to = isoDate(input.to)
    if (from && to && from <= to && daysBetween(from, to) <= MAX_SPAN_DAYS) {
      return named("custom", from, to, `${from} to ${to}`)
    }
    return resolveRange({ range: "30d" }, today)
  }
  if (preset === "semester") {
    const year = today.slice(0, 4)
    const from = Number(today.slice(5, 7)) <= 6 ? `${year}-01-01` : `${year}-07-01`
    return named("semester", from, today, "This semester")
  }
  if (preset === "all") {
    return named("all", ALL_TIME_START, today, "All time")
  }
  return named("30d", addDays(today, -29), today, "Last 30 days")
}

function named(preset: RangePreset, from: string, to: string, label: string): AnalyticsRange {
  return { preset, from, to, label, filename: `equista-analytics-${from}-to-${to}.csv` }
}

// Query string that reproduces a range, used by the export link and the form.
export function rangeQuery(range: AnalyticsRange) {
  const params = new URLSearchParams({ range: range.preset })
  if (range.preset === "custom") {
    params.set("from", range.from)
    params.set("to", range.to)
  }
  return params.toString()
}
