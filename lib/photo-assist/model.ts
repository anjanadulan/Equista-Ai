import type { HiddenDetail } from "../ownership/model"

/** Value the consent box must send before a photo leaves for OpenAI. */
export const PHOTO_ASSIST_CONSENT = "openai-photo-v1"

export const MAX_SUGGESTED_DETAILS = 3

export const sensitiveContents = [
  "face",
  "id_card",
  "phone_number",
  "document",
] as const
export type SensitiveContent = (typeof sensitiveContents)[number]

/** Nothing here is saved. The finder checks, edits and submits it, or throws it away. */
export type PhotoSuggestion = {
  title: string | null
  categoryId: string | null
  categorySlug: string | null
  /** A canonical colour term from lib/language/concepts.ts, or null. */
  color: string | null
  /** Facts for ownership checks. They must not be shown to anyone but the finder and staff. */
  details: HiddenDetail[]
  /** Personal content seen in the photo. Warn the finder to retake or crop it. */
  sensitive: SensitiveContent[]
}

export type PhotoAssistResult =
  /** No OpenAI key is configured: hide the feature. */
  | { status: "off" }
  | { status: "error"; message: string }
  | { status: "ok"; suggestion: PhotoSuggestion }
