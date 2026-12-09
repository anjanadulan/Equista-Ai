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
        FROM equista.campus_watches w
        WHERE w.actor_id=${actor}`,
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

export async function sendReturnThanks(
  actorId: string,
  claim: string,
  preset: ThanksPreset
): Promise<boolean> {
  const [row] =
    await getDatabase()`SELECT equista.send_return_thanks(${actorId},${claim},${preset}) AS saved`
  return Boolean(row.saved)
}

export async function saveCampusWatch(
  actorId: string,
  category: string | null,
  zone: string | null,
  from: number | null,
  to: number | null
): Promise<boolean> {
  const [row] =
    await getDatabase()`SELECT equista.save_campus_watch(${actorId},${category},${zone},${from},${to}) AS saved`
  return Boolean(row.saved)
}

export async function clearCampusWatch(actorId: string) {
  const [row] = await getDatabase()`SELECT equista.save_campus_watch(${actorId},NULL,NULL,NULL,NULL) AS ok`
  return row?.ok === true
}

export async function dismissWatchSuggestion(actorId: string, id: string) {
  const [row] = await getDatabase()`SELECT equista.dismiss_watch_suggestion(${actorId},${id}) AS ok`
  return row?.ok === true
}
