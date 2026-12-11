import type { Translator } from "./messages"
import english from "./messages/en.json" with { type: "json" }

const validationKeys = Object.fromEntries(
  Object.entries(english.errors.validation).map(([key, value]) => [value, key])
) as Partial<Record<string, keyof typeof english.errors.validation>>

export function validationMessage({ t }: Translator, value: string) {
  const key = Object.hasOwn(validationKeys, value)
    ? validationKeys[value]
    : undefined
  return key ? t(`errors.validation.${key}`) : value
}

export function validationFeedback(
  translator: Translator,
  error: { message: string; fields?: Record<string, string | undefined> }
) {
  return {
    message: validationMessage(translator, error.message),
    ...(error.fields && {
      fields: Object.fromEntries(
        Object.entries(error.fields).map(([key, message]) => [
          key,
          message ? validationMessage(translator, message) : message,
        ])
      ),
    }),
  }
}
