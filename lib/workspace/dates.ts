import { createTranslator } from "../i18n/messages.ts"
import type { Locale } from "../i18n/locale.ts"

export function dateText(
  value: string,
  withTime = false,
  timeZone = "Asia/Colombo",
  locale: Locale = "en"
) {
  return createTranslator(locale).date(
    value,
    withTime
      ? { dateStyle: "medium", timeStyle: "short", timeZone }
      : { month: "short", day: "numeric", year: "numeric", timeZone }
  )
}
