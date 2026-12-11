export function dateText(value: string, withTime = false, timeZone?: string) {
  const parsed = new Date(value)
  if (!Number.isFinite(parsed.getTime())) return "Unknown date"
  return new Intl.DateTimeFormat(
    "en",
    withTime
      ? { dateStyle: "medium", timeStyle: "short", timeZone }
      : { month: "short", day: "numeric", year: "numeric", timeZone }
  ).format(parsed)
}
