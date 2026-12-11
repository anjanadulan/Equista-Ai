import assert from "node:assert/strict"
import test from "node:test"
import { fixture } from "./feedback-fixture.mjs"
import { JINA_EMBEDDING_VERSION as version } from "../lib/matching/model.ts"


test("photo search ranks by cosine and excludes unavailable or unapproved photos", async (t) => {
  const { query, save, finder } = await fixture(t)
  const nearest = await save(finder, "Found", true)
  const second = await save(finder, "Found", true)
  const hidden = await save(finder, "Found", true)
  const closed = await save(finder, "Found", true)
  const unapproved = await save(finder, "Found")
  const lost = await save(finder, "Lost", true)
  await query("UPDATE equista.reports SET hidden=true, moderation_reason='Test' WHERE id=$1", [hidden])
  await query("UPDATE equista.reports SET status='Closed' WHERE id=$1", [closed])
  const embedding = (a, b) => JSON.stringify([a, b, ...Array(510).fill(0)])
  for (const id of [nearest, second, hidden, closed, unapproved, lost]) {
    await query(`INSERT INTO equista.report_embeddings (report_id,revision,modality,model_version,embedding)
      VALUES ($1,1,'image',$2,$3)`, [id, version, id === second ? embedding(.6, .8) : embedding(1, 0)])
  }
  const rows = await query("SELECT * FROM equista.search_listings_by_photo($1,NULL,NULL)", [embedding(1, 0)])
  assert.deepEqual(rows.map(({ id }) => id), [nearest, second])
  assert.deepEqual(rows.map(({ similarity_band }) => similarity_band), ["High photo similarity", "Possible photo similarity"])
  assert.ok(rows.every((row) => !("embedding" in row) && !("object_key" in row)))
})
