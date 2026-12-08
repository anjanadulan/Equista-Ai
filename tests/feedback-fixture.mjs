import { randomUUID } from "node:crypto"

import { JINA_EMBEDDING_VERSION as version } from "../lib/matching/model.ts"
import { freshDatabase } from "./db-fixture.mjs"

export async function fixture(t) {
  const db = await freshDatabase()
  t.after(() => db.close())
  const query = async (sql, values = []) => (await db.query(sql, values)).rows
  const [owner, finder, admin, category, zone] = Array.from({ length: 5 }, randomUUID)
  await query("INSERT INTO equista.profiles(id,display_name,role) VALUES ($1,'Owner','Reporter'),($2,'Finder','Reporter'),($3,'Admin','Administrator')", [owner, finder, admin])
  await query("INSERT INTO equista.categories(id,slug,name) VALUES ($1,'feedback','Feedback')", [category])
  await query("INSERT INTO equista.zones(id,slug,name) VALUES ($1,'feedback','Feedback')", [zone])
  async function save(actor, kind, approved = false) {
    const id = randomUUID()
    await query(`SELECT * FROM equista.save_report_with_matching_consent(
      $1,$2,NULL,$3,'Blue bag','Blue school backpack','private details',
      $4,$5,'2026-11-01T02:30:00Z','replace',$6,8,$7,$8)`,
      [actor, id, kind, category, zone, `reports/${id}/${randomUUID()}.webp`, approved, approved ? version : null])
    return id
  }
  return { query, save, owner, finder, admin }
}
