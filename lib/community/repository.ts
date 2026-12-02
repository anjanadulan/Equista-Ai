import "server-only"
import { getDatabase } from "@/lib/db"
import { isReportId } from "@/lib/reports/validation"
import { getReportTaxonomy } from "@/lib/reports/repository"
import type { Choice, CommunityInbox, ThanksPreset } from "./model"

export async function getThanksState(actor: string, claim: string) {
  if (!isReportId(claim)) return null
  const [row] =
    await getDatabase()`SELECT preset FROM equista.return_thanks_state(${actor},${claim})`
  return row ? { preset: row.preset as ThanksPreset | null } : null
}

export async function getCommunityInbox(
  actor: string
): Promise<CommunityInbox> {
  const sql = getDatabase()
  const [thanks, watches, suggestions, taxonomy] = await Promise.all([
    sql`SELECT preset FROM equista.received_return_thanks(${actor})`,
    sql`SELECT w.category_id AS "categoryId", w.zone_id AS "zoneId",
          w.quiet_from AS "quietFrom", w.quiet_to AS "quietTo"
        FROM equista.campus_watches w JOIN equista.profiles p ON p.id=w.actor_id AND p.role='Reporter'
        WHERE p.id=${actor}`,
    sql`SELECT id,title FROM equista.watch_suggestions(${actor})`,
    getReportTaxonomy(),
  ])
  const choices = (rows: typeof taxonomy.categories): Choice[] =>
    rows
      .filter((row) => row.active)
      .map((row) => ({ value: row.id, label: row.name }))
  return {
    thanks: thanks as CommunityInbox["thanks"],
    watch: (watches[0] as CommunityInbox["watch"]) ?? null,
    suggestions: suggestions as CommunityInbox["suggestions"],
    categories: choices(taxonomy.categories),
    zones: choices(taxonomy.zones),
  }
}
