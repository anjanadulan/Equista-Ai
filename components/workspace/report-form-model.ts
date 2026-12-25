import type { PhotoSuggestion } from "@/lib/photo-assist/model"
import type { ReportField } from "@/lib/reports/model"
import type { ItemKind } from "@/lib/workspace/model"

/** Everything typed in the report form. The photo is kept beside it. */
export type ReportFields = {
  title: string
  categoryId: string
  zoneId: string
  eventAt: string
  summary: string
  details: string
}

export type FormStep = "item" | "place" | "details" | "photo" | "foundItem"

export const formSteps: Record<ItemKind, readonly FormStep[]> = {
  Lost: ["item", "place", "details"],
  Found: ["photo", "foundItem"],
}

const stepFields: Record<FormStep, readonly ReportField[]> = {
  item: ["title", "categoryId"],
  place: ["zoneId", "eventAt"],
  details: ["summary", "details", "photo"],
  photo: ["photo"],
  foundItem: ["title", "categoryId", "zoneId", "eventAt", "summary", "details"],
}

export function readKind(value: string | null | undefined): ItemKind | null {
  const kind = value?.toLowerCase()
  return kind === "lost" ? "Lost" : kind === "found" ? "Found" : null
}

export const stepHref = (kind: ItemKind, step: number) =>
  `/workspace/reports/new?kind=${kind}` + (step > 0 ? `&step=${step + 1}` : "")

/** Only the errors that can be fixed on this step. */
export function errorsOn<T>(step: FormStep, fields: Partial<Record<ReportField, T>>) {
  return Object.fromEntries(
    Object.entries(fields).filter(
      ([field, value]) => value && stepFields[step].includes(field as ReportField)
    )
  ) as Partial<Record<ReportField, T>>
}

/** The first step with an error, so the person is taken to it. */
export function stepWithError(
  kind: ItemKind,
  fields: Partial<Record<ReportField, unknown>>
) {
  return formSteps[kind].findIndex(
    (step) => Object.keys(errorsOn(step, fields)).length > 0
  )
}

/**
 * The step to show for `?step=`. After a reload the typed values are gone, so a later step
 * falls back to the first one that still needs an answer.
 */
export function openStep(
  kind: ItemKind,
  requested: string | null,
  fields: ReportFields,
  photoSettled: boolean
) {
  const complete: Record<FormStep, boolean> = {
    item: Boolean(fields.title.trim() && fields.categoryId),
    place: Boolean(fields.zoneId && fields.eventAt),
    details: true,
    photo: photoSettled,
    foundItem: true,
  }
  const steps = formSteps[kind]
  const wanted = Math.min(Math.max((Number(requested) || 1) - 1, 0), steps.length - 1)
  const missing = steps.findIndex((step) => !complete[step])
  return missing < 0 ? wanted : Math.min(wanted, missing)
}

/** Nothing about the found item was filled in, so the photo has to be enough. */
export const isBlankItem = ({ title, categoryId, zoneId, summary }: ReportFields) =>
  !title.trim() && !categoryId && !zoneId && !summary.trim()

export type TimePick = "now" | "morning" | "yesterday" | "twoDays"

const dayBefore = (day: string, days: number) => {
  const date = new Date(day + "T00:00:00Z")
  date.setUTCDate(date.getUTCDate() - days)
  return date.toISOString().slice(0, 10)
}

/** Quick answers to "when?". `now` and the values are campus times, like "2026-12-25T18:04". */
export function timePicks(now: string): { id: TimePick; value: string }[] {
  const [day, time] = now.split("T")
  return [
    { id: "now", value: now },
    ...(time > "09:00" ? [{ id: "morning" as const, value: day + "T09:00" }] : []),
    { id: "yesterday", value: dayBefore(day, 1) + "T12:00" },
    { id: "twoDays", value: dayBefore(day, 2) + "T12:00" },
  ]
}

export type SuggestedFields = Partial<Pick<ReportFields, "title" | "categoryId">>

/** Fills empty fields only. Something a person typed is never replaced. */
export function applySuggestion(
  fields: ReportFields,
  { title, categoryId }: Pick<PhotoSuggestion, "title" | "categoryId">
): { fields: ReportFields; suggested: SuggestedFields } {
  const suggested: SuggestedFields = {
    ...(title && !fields.title.trim() && { title }),
    ...(categoryId && !fields.categoryId && { categoryId }),
  }
  return { fields: { ...fields, ...suggested }, suggested }
}

/** Takes back suggestions nobody changed, for example when the photo is replaced. */
export function withdrawSuggestion(fields: ReportFields, suggested: SuggestedFields) {
  const next = { ...fields }
  for (const [key, value] of Object.entries(suggested) as [keyof SuggestedFields, string][])
    if (next[key] === value) next[key] = ""
  return next
}
