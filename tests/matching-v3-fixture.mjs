import { randomUUID } from "node:crypto"
import { reportAttributes } from "../lib/matching/attributes.ts"
import { JINA_EMBEDDING_VERSION } from "../lib/matching/model.ts"
import { PHOTO_FIRST_CATEGORY, PHOTO_FIRST_SUMMARY, PHOTO_FIRST_TITLE, PHOTO_FIRST_ZONE } from "../lib/reports/photo-first.ts"
import { freshDatabase } from "./db-fixture.mjs"

/** Unit vector whose cosine with vector(1) is `cosine`. */
export const vector = (cosine = 1) =>
  JSON.stringify([cosine, Math.sqrt(1 - cosine ** 2), ...Array(510).fill(0)])

export async function rankerFixture(t) {
  const db = await freshDatabase()
  t.after(() => db.close())
  const query = async (sql, values = []) => (await db.query(sql, values)).rows
  const [owner, finder, bottles, bags, library, canteen] = Array.from({ length: 6 }, randomUUID)
  await query("INSERT INTO equista.profiles(id,display_name) VALUES ($1,'Owner'),($2,'Finder')", [owner, finder])
  await query("INSERT INTO equista.categories(id,slug,name) VALUES ($1,'bottles','Bottles'),($2,'bags','Bags')", [bottles, bags])
  await query("INSERT INTO equista.zones(id,slug,name) VALUES ($1,'library','Library'),($2,'canteen','Canteen')", [library, canteen])

  async function add(kind, title, summary, options = {}) {
    const { text = 1, photo = null, category = bottles, zone = library, at = "2026-11-01T10:00:00Z", photoOnly = false, complete = true } = options
    const id = randomUUID()
    const [saved] = await query(
      "SELECT result FROM equista.save_report_with_matching_consent($1,$2,NULL,$3,$4,$5,'',$6,$7,$8,$9,$10,$11,$12,$13)",
      [options.owner ?? (kind === "Lost" ? owner : finder), id, kind, photoOnly ? PHOTO_FIRST_TITLE : title,
        photoOnly ? PHOTO_FIRST_SUMMARY : summary, photoOnly ? PHOTO_FIRST_CATEGORY : category,
        photoOnly ? PHOTO_FIRST_ZONE : zone, at, photo === null ? "remove" : "replace",
        photo === null ? null : `reports/${id}/${id}.webp`, photo === null ? null : 9, photo !== null, JINA_EMBEDDING_VERSION])
    if (saved.result !== "saved") throw new Error(saved.result)
    for (const [modality, cosine] of [["text", photoOnly ? null : text], ["image", photo]])
      if (cosine !== null)
        await query("INSERT INTO equista.report_embeddings(report_id,revision,modality,model_version,embedding) VALUES ($1,1,$2,$3,$4)",
          [id, modality, JINA_EMBEDDING_VERSION, vector(cosine)])
    if (complete)
      await query("UPDATE equista.matching_jobs SET state='complete', attributes=$2 WHERE report_id=$1",
        [id, JSON.stringify(photoOnly ? reportAttributes("", "") : reportAttributes(title, summary))])
    return id
  }
  const rank = async (source, peer) =>
    (await query("SELECT peer_id, score::float8, evidence_score::float8, factors FROM equista.rank_matches($1)", [source]))
      .find((row) => row.peer_id === peer)
  const [{ settings }] = await query("SELECT equista.match_ranker() AS settings")
  return { db, query, add, rank, settings, owner, finder, bottles, bags, library, canteen }
}
