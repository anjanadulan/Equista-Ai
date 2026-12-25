import type { Translator } from "./messages"
import english from "./messages/en.json" with { type: "json" }

const validationKeys = Object.fromEntries(
  Object.entries(english.errors.validation).map(([key, value]) => [value, key])
) as Partial<Record<string, keyof typeof english.errors.validation>>

/** Messages that quote what somebody typed: Take out “{part}”. */
const quotedMessages = Object.keys(validationKeys)
  .filter((message) => message.includes("{part}"))
  .map((message) => ({ message, ends: message.split("{part}") }))

export function validationMessage({ t }: Translator, value: string) {
  const quoted = quotedMessages.find(({ ends: [start, end] }) => value.startsWith(start) && value.endsWith(end))
  const message = quoted?.message ?? value
  const key = Object.hasOwn(validationKeys, message) ? validationKeys[message] : undefined
  if (!key) return value
  return t(`errors.validation.${key}`, quoted && { part: value.slice(quoted.ends[0].length, -quoted.ends[1].length) })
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
