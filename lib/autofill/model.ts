export type AutofillFields = {
  title: string
  summary: string
  categoryId: string
}

export type AutofillSuggestion = AutofillFields & {
  colors: string[]
  materials: string[]
}

export type AppliedSuggestion = Partial<AutofillFields>
export type AutofillOutcome = "accepted-unchanged" | "edited" | "rejected"

const fieldNames = ["title", "summary", "categoryId"] as const

export function mergeAutofill<T extends AutofillFields>(
  current: T,
  suggestion: AutofillFields
) {
  const fields = { ...current }
  const applied: AppliedSuggestion = {}
  for (const name of fieldNames) {
    if (!current[name].trim() && suggestion[name]) {
      fields[name] = suggestion[name]
      applied[name] = suggestion[name]
    }
  }
  return { fields, applied }
}

export function discardAutofill<T extends AutofillFields>(
  current: T,
  applied: AppliedSuggestion
) {
  const fields = { ...current }
  for (const name of fieldNames) {
    if (current[name] === applied[name]) fields[name] = ""
  }
  return fields
}

export function autofillSaveOutcome(
  current: AutofillFields,
  applied: AppliedSuggestion
): AutofillOutcome {
  return fieldNames.every(
    (name) =>
      applied[name] === undefined || current[name].trim() === applied[name]
  )
    ? "accepted-unchanged"
    : "edited"
}
