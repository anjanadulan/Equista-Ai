import { createTranslator } from "../i18n/messages.ts"
import type { Locale } from "../i18n/locale.ts"

export function deskDateTime(value: Date | string, locale: Locale = "en") {
  return createTranslator(locale).date(value, {
    dateStyle: "medium",
    timeStyle: "short",
  })
}
