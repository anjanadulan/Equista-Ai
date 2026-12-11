"use server"

import { validationMessage } from "@/lib/i18n/feedback"
import { getTranslator } from "@/lib/i18n/server"
import { rateLimitMessage } from "@/lib/rate-limit-policy"
import { requireViewer } from "@/lib/auth/viewer"
import { consumeRateLimit } from "@/lib/rate-limit"
import type { SafeListing } from "@/lib/reports/model"
import { isReportId } from "@/lib/reports/validation"
import { embedSearchPhoto, photoSearchFallback } from "./embedding"
import { searchListingsByPhoto } from "./repository"

type PhotoSearchState = { error?: string; results?: (SafeListing & { band: string })[] }

export async function searchByPhoto(
  _previous: PhotoSearchState,
  form: FormData
): Promise<PhotoSearchState> {
  const translator = await getTranslator()
  const { t } = translator
  const viewer = await requireViewer("/workspace/search?mode=photo")
  const photo = form.get("photo")
  const category = form.get("category")
  const zone = form.get("zone")
  if (!(photo instanceof File)) return { error: t("errors.action.chooseAPhotoFirst") }
  if ((category && !isReportId(category)) || (zone && !isReportId(zone))) {
    return { error: t("errors.action.chooseAValidCategoryAndCampusZone") }
  }

  const limit = await consumeRateLimit(viewer.id, "photo_search")
  if (!limit.ok) return { error: rateLimitMessage(limit.retryAfterSeconds, t) }
  const embedded = await embedSearchPhoto(photo, process.env.JINA_API_KEY)
  if ("error" in embedded) return { error: validationMessage(translator, embedded.error ?? photoSearchFallback) }

  try {
    const results = await searchListingsByPhoto({
      vector: embedded.vector,
      // Truthy values were validated as report ids above; empty means "any".
      categoryId: category ? String(category) : null,
      zoneId: zone ? String(zone) : null,
    })
    return { results }
  } catch {
    return { error: validationMessage(translator, photoSearchFallback) }
  }
}
