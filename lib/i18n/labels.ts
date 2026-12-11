import type { Translator } from "./messages"
import english from "./messages/en.json" with { type: "json" }

const names = Object.fromEntries(
  Object.entries(english.labels).map(([key, value]) => [value, key])
) as Partial<Record<string, keyof typeof english.labels>>

// Use only with closed application enums and other system-generated labels.
export function displayValue({ t }: Translator, value: string) {
  const key = Object.hasOwn(names, value) ? names[value] : undefined
  return key ? t(`labels.${key}`) : value
}
