import assert from "node:assert/strict"
import test from "node:test"
import { fixture } from "./feedback-fixture.mjs"
import { JINA_EMBEDDING_VERSION as version } from "../lib/matching/model.ts"

test("feedback upserts, filters its owner's suggestions and inbox, and gates metrics", async (t) => {
  const { query, save, owner, finder, admin } = await fixture(t)
  const lost = await save(owner, "Lost")
  const found = await save(finder, "Found")
  const other = await save(finder, "Found")
  const insertPair = async (id, score) => (await query(`
    INSERT INTO equista.match_candidates
      (lost_id,lost_revision,found_id,found_revision,model_version,ranker_version,score,evidence_score,factors)
    VALUES ($1,1,$2,1,$3,'combined-v2',$4,$4,'{}') RETURNING id`, [lost, id, version, score]))[0].id
  const first = await insertPair(found, .9)
  const second = await insertPair(other, .8)
  await query("INSERT INTO equista.match_alerts(candidate_id,recipient_id) VALUES ($1,$2),($1,$3)", [first, owner, finder])
  const feedback = (id, verdict, reason = null) => query("SELECT equista.save_match_feedback($1,$2,$3,$4,$5) AS saved", [owner, lost, id, verdict, reason])
  assert.deepEqual(await feedback(second, "rejected"), [{ saved: true }])
  assert.deepEqual(await feedback(first, "rejected", "wrong_colour"), [{ saved: true }])
  assert.equal((await query("SELECT * FROM equista.report_suggestions($1,$2)", [owner, lost])).length, 0)
  assert.equal((await query("SELECT * FROM equista.report_suggestions($1,$2)", [finder, found])).length, 1)
  assert.deepEqual(await query("SELECT recipient_id FROM equista.inbox_entries WHERE source = 'match'"), [{ recipient_id: finder }])
  assert.deepEqual(await feedback(first, "confirmed"), [{ saved: true }])
  assert.deepEqual(await query("SELECT verdict,reason FROM equista.match_feedback WHERE candidate_id=$1", [first]), [{ verdict: "confirmed", reason: null }])
  await query("INSERT INTO equista.claims(found_report_id,lost_report_id,claimant_id) VALUES ($1,$2,$3)", [found, lost, owner])
  const metrics = (actor) => query(`SELECT band, suggestions, precision_at_1::float8, precision_at_5::float8,
    confirmed_rate::float8, claims, handovers FROM equista.read_match_feedback_metrics($1)`, [actor])
  assert.deepEqual(await metrics(owner), [])
  assert.deepEqual(await metrics(admin), [{ band: "Strong", suggestions: 2, precision_at_1: 1, precision_at_5: .5, confirmed_rate: .5, claims: 1, handovers: 0 }])
})
