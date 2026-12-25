"use server"

import sharp from "sharp"

import { requireViewer } from "@/lib/auth/viewer"
import { getTranslator } from "@/lib/i18n/server"
import { validationMessage } from "@/lib/i18n/feedback"
import { consumeRateLimit } from "@/lib/rate-limit"
import { rateLimitMessage } from "@/lib/rate-limit-policy"
import { normalizeReportPhoto } from "@/lib/reports/photo-image"
import { PHOTO_ASSIST_CONSENT, type PhotoAssistResult } from "./model"
import { describePhoto, photoAssistConfig } from "./provider"
import { listAssistCategories } from "./repository"

/** Enough to read small marks, and cheaper to send than the stored size. */
const LONGEST_SIDE = 1280

const languages = { en: "English", si: "Sinhala", ta: "Tamil" }

/**
 * Reads a found photo with OpenAI and proposes form values. Expects `photo` (File) and
 * `photoAssistConsent` = PHOTO_ASSIST_CONSENT. Saves nothing.
 */
export async function suggestFromPhoto(
  formData: FormData
): Promise<PhotoAssistResult> {
  const config = photoAssistConfig()
  if (!config) return { status: "off" }
  const viewer = await requireViewer("/workspace/reports/new")
  const translator = await getTranslator()
  const { t } = translator

  const photo = formData.get("photo")
  if (!(photo instanceof File) || photo.size === 0)
    return { status: "error", message: t("errors.action.chooseAPhotoFirst") }
  if (formData.get("photoAssistConsent") !== PHOTO_ASSIST_CONSENT)
    return { status: "error", message: t("errors.action.photoAssistConsent") }

  const limit = await consumeRateLimit(viewer.id, "photo_assist")
  if (!limit.ok)
    return {
      status: "error",
      message: rateLimitMessage(limit.retryAfterSeconds, t),
    }

  let body: Buffer
  try {
    // Re-encoding also removes location and camera metadata.
    body = await sharp(await normalizeReportPhoto(photo))
      .resize({
        width: LONGEST_SIDE,
        height: LONGEST_SIDE,
        fit: "inside",
        withoutEnlargement: true,
      })
      .webp({ quality: 84 })
      .toBuffer()
  } catch (error) {
    return {
      status: "error",
      message: validationMessage(
        translator,
        error instanceof Error ? error.message : ""
      ),
    }
  }

  const suggestion = await listAssistCategories()
    .then((categories) =>
      describePhoto(config, {
        photo: body,
        categories,
        language: languages[translator.locale],
      })
    )
    .catch(() => null)
  return suggestion
    ? { status: "ok", suggestion }
    : { status: "error", message: t("errors.action.photoAssistUnavailable") }
}
