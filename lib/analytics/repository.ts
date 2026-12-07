import "server-only"

import { getDatabase } from "@/lib/db"
import { parseAnalyticsSummary, type AnalyticsSummary } from "@/lib/analytics/model"
import type { AnalyticsRange } from "@/lib/analytics/range"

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
  return parseAnalyticsSummary(row?.result)
}
