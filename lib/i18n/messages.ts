import { DEFAULT_LOCALE, intlLocale, type Locale } from "./locale.ts"
import en from "./messages/en.json" with { type: "json" }
import si from "./messages/si.json" with { type: "json" }
import ta from "./messages/ta.json" with { type: "json" }

type Messages = { [key: string]: string | Messages }
type Params = Record<string, string | number>
type MessageKeys<T> = {
  [K in keyof T & string]: T[K] extends string
    ? K
    : T[K] extends { other: string }
      ? Exclude<keyof T[K], Intl.LDMLPluralRule> extends never
        ? K
        : `${K}.${MessageKeys<T[K]>}`
      : `${K}.${MessageKeys<T[K]>}`
}[keyof T & string]
export type MessageKey = MessageKeys<typeof en>

const dictionaries: Record<Locale, Messages> = { en, si, ta }
const englishPlurals = new Intl.PluralRules("en")

const SINHALA_DATE_NAMES: Record<string, string> = {
  Jan: "ජනවාරි", Feb: "පෙබරවාරි", Mar: "මාර්තු", Apr: "අප්‍රේල්", May: "මැයි", Jun: "ජූනි",
  Jul: "ජූලි", Aug: "අගෝස්තු", Sep: "සැප්තැම්බර්", Oct: "ඔක්තෝබර්", Nov: "නොවැම්බර්", Dec: "දෙසැම්බර්",
  Mon: "සඳුදා", Tue: "අඟහරුවාදා", Wed: "බදාදා", Thu: "බ්‍රහස්පතින්දා", Fri: "සිකුරාදා", Sat: "සෙනසුරාදා", Sun: "ඉරිදා",
}

/**
 * Chrome ships no Sinhala date names and writes English instead. The server does have them,
 * so the two would render different text. Here both take the names from the table above.
 */
function formatSinhalaDate(value: Date, options: Intl.DateTimeFormatOptions) {
  return new Intl.DateTimeFormat("en-GB", options)
    .formatToParts(value)
    .map(({ type, value: text }) =>
      type === "month" || type === "weekday"
        ? (SINHALA_DATE_NAMES[text.slice(0, 3)] ?? text)
        : text
    )
    .join("")
}

function lookup(locale: Locale, key: string) {
  let value: string | Messages | undefined = dictionaries[locale]
  for (const segment of key.split(".")) {
    if (typeof value !== "object" || !Object.hasOwn(value, segment))
      return undefined
    value = value[segment]
  }
  return typeof value === "string" ? value : undefined
}

export function createTranslator(locale: Locale) {
  const language = intlLocale(locale)
  const numbers = new Intl.NumberFormat(language)
  const plurals = new Intl.PluralRules(language)

  function get(key: MessageKey, params?: Params) {
    const count = params?.count
    const category = typeof count === "number" ? plurals.select(count) : null
    const find = (inLocale: Locale, plural: Intl.LDMLPluralRule | null) =>
      (plural &&
        (lookup(inLocale, `${key}.${plural}`) ??
          lookup(inLocale, `${key}.other`))) ||
      lookup(inLocale, key)
    const own = find(locale, category)
    if (own === undefined && process.env.NODE_ENV === "development") {
      console.warn(`Missing i18n message "${key}" for ${locale}.`)
    }
    const message =
      own ??
      find(
        DEFAULT_LOCALE,
        typeof count === "number" ? englishPlurals.select(count) : null
      )
    return (message ?? key).replace(
      /\{(\w+)\}/g,
      (placeholder: string, name: string) => {
        const value = params?.[name]
        return typeof value === "number"
          ? numbers.format(value)
          : (value ?? placeholder)
      }
    )
  }

  return {
    locale,
    t: get,
    number: (value: number, options?: Intl.NumberFormatOptions) =>
      options
        ? new Intl.NumberFormat(language, options).format(value)
        : numbers.format(value),
    date: (value: Date | string, options?: Intl.DateTimeFormatOptions) => {
      const parsed = new Date(value)
      if (!Number.isFinite(parsed.getTime())) return get("common.unknownDate")
      const format = { timeZone: "Asia/Colombo", ...options }
      return locale === "si"
        ? formatSinhalaDate(parsed, format)
        : new Intl.DateTimeFormat(language, format).format(parsed)
    },
  }
}

export type Translator = ReturnType<typeof createTranslator>
