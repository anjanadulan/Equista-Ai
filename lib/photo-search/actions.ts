"use server"

import { validationMessage } from "@/lib/i18n/feedback"
import { getTranslator } from "@/lib/i18n/server"
import { rateLimitMessage } from "@/lib/rate-limit-policy"
import { requireViewer } from "@/lib/auth/viewer"
import { getDatabase } from "@/lib/db"
import { consumeRateLimit } from "@/lib/rate-limit"
import type { SafeListing } from "@/lib/reports/model"
import { isReportId } from "@/lib/reports/validation"
import { embedSearchPhoto, photoSearchFallback } from "./embedding"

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
    const sql = getDatabase()
    const results = await sql`
      SELECT id, kind, title, safe_summary AS summary, category_id AS "categoryId",
        category_name AS "categoryName", zone_id AS "zoneId", zone_name AS "zoneName",
        event_date::text AS "eventDate", similarity_band AS band
      FROM equista.search_listings_by_photo(${JSON.stringify(embedded.vector)}::public.vector,
        ${category || null}, ${zone || null})
    `
    return { results: results as (SafeListing & { band: string })[] }
  } catch {
    return { error: validationMessage(translator, photoSearchFallback) }
  }
}
