import "server-only"

import { getDatabase } from "@/lib/db"
import type { SafeListing } from "@/lib/reports/model"

export async function searchListingsByPhoto(input: {
  vector: readonly number[]
  categoryId: string | null
  zoneId: string | null
}) {
  const { vector, categoryId, zoneId } = input
  const sql = getDatabase()
  const results = await sql`
      SELECT id, kind, title, safe_summary AS summary, category_id AS "categoryId",
        category_name AS "categoryName", zone_id AS "zoneId", zone_name AS "zoneName",
        event_date::text AS "eventDate", similarity_band AS band
      FROM equista.search_listings_by_photo(${JSON.stringify(vector)}::public.vector,
        ${categoryId}, ${zoneId})
    `
  return results as (SafeListing & { band: string })[]
}
