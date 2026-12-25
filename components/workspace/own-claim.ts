import "server-only"

import { getDatabase } from "@/lib/db"
import { isReportId } from "@/lib/reports/validation"

/** The viewer's own active claim on a found item, so the page links to it instead of offering a second one. */
export async function readOwnClaim(actorId: string, foundId: string): Promise<string | null> {
  if (!isReportId(foundId)) return null
  const sql = getDatabase()
  const [row] = await sql`
    SELECT id FROM equista.claims
    WHERE claimant_id = ${actorId} AND found_report_id = ${foundId} AND status IN ('Pending', 'Approved')
    ORDER BY status DESC LIMIT 1
  `
  return row?.id ?? null
}

/** The viewer's own active claim that names this lost report. */
export async function readReportClaim(actorId: string, lostId: string): Promise<string | null> {
  const sql = getDatabase()
  const [row] = await sql`
    SELECT id FROM equista.claims
    WHERE claimant_id = ${actorId} AND lost_report_id = ${lostId} AND status IN ('Pending', 'Approved')
    ORDER BY status DESC LIMIT 1
  `
  return row?.id ?? null
}
