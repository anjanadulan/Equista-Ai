import "server-only"

import { getDatabase } from "@/lib/db"
import { parseAnalyticsSummary, type AnalyticsSummary } from "@/lib/analytics/model"
import type { AnalyticsRange } from "@/lib/analytics/range"
import { PHOTO_FIRST_ZONE_NAME } from "@/lib/reports/photo-first"

// Runs the Administrator-only aggregate function. The database rejects any other actor, so the
// caller's role check is a convenience for the page and the export, not the access control.
export async function getAnalyticsSummary(
  actorId: string,
  range: Pick<AnalyticsRange, "from" | "to">
): Promise<AnalyticsSummary> {
  const sql = getDatabase()
  const [row] = await sql`
    SELECT equista.analytics_summary(${actorId}::uuid, ${range.from}::date, ${range.to}::date) AS result
  `
  const summary = parseAnalyticsSummary(row?.result)
  // Only photo-only Found reports use the built-in zone, so it has no lost items to chart.
  return { ...summary, zones: summary.zones.filter((zone) => zone.name !== PHOTO_FIRST_ZONE_NAME) }
}
