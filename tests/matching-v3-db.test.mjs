import assert from "node:assert/strict"
import test from "node:test"
import { MATCH_RANKER, matchConfidence, matchConflicts, strongestMatchFactors } from "../lib/matching/model.ts"
import { reportAttributes } from "../lib/matching/attributes.ts"
import { createJobStore } from "../workers/matching/store.ts"
import { consume } from "../workers/matching/processing.ts"
import { rankerFixture } from "./matching-v3-fixture.mjs"

test("the SQL settings and the TypeScript band agree", async (t) => {
  const { query, settings } = await rankerFixture(t)
  assert.equal(settings.version, MATCH_RANKER)
  assert.equal(matchConfidence(settings.strong), "Strong match")
  assert.equal(matchConfidence(settings.strong - 0.000001), "Possible match")
  assert.ok(settings.cutoff > 0 && settings.cutoff < settings.strong && settings.strong < 1)
  for (const score of [0, settings.strong - 0.000001, settings.strong, 1]) {
    const [{ band }] = await query("SELECT equista.match_band($1,$2) AS band", [MATCH_RANKER, score])
    assert.equal(band + " match", matchConfidence(score))
  }
  assert.deepEqual(
    await query("SELECT equista.match_band('combined-v2',0.649771) AS strong, equista.match_band('photo-text-v1',0.6497) AS possible"),
    [{ strong: "Strong", possible: "Possible" }]
  )
})

// Cosines are near the lowest the live provider returned for the same item in the calibration set of
// evaluation/multilingual: .53 in Sinhala, .60 in Tamil and .62 in Singlish. English is lower than any there.
test("text-only reports match without a shared English word, in any of the four languages", async (t) => {
  const { add, rank, settings } = await rankerFixture(t)
  const lost = await add("Lost", "Blue flask", "Steel, left after lunch")
  for (const [title, summary, cosine] of [
    ["Navy water bottle", "Metal one on a bench", 0.57],
    ["නිල් වතුර බෝතලය", "කෑම කාමරයේ තිබුණු එකක්", 0.5],
    ["நீல தண்ணீர் போத்தல்", "மேசையில் இருந்தது", 0.5],
    ["nil pata wathura bothale", "canteen eke thibba", 0.62],
  ]) {
    const pair = await rank(lost, await add("Found", title, summary, { text: cosine }))
    assert.ok(pair.evidence_score >= settings.cutoff, `${title}: ${pair.evidence_score}`)
    assert.ok(strongestMatchFactors(pair.factors).some(({ label }) => label === "Same item type"))
    assert.deepEqual(matchConflicts(pair.factors), [])
  }
})

test("contradicting colour or item type counts against a pair even when the wording is close", async (t) => {
  const { add, rank, settings, bags } = await rankerFixture(t)
  const lost = await add("Lost", "Black backpack", "Laptop inside", { category: bags })
  const found = (title, text = 0.75) => add("Found", title, "Laptop inside", { category: bags, text })
  const same = await rank(lost, await found("Black rucksack"))
  const blue = await rank(lost, await found("Blue backpack"))
  const phone = await rank(lost, await found("Black phone", 0.6))
  const dark = await rank(lost, await found("Gray backpack"))
  const unknown = await rank(lost, await found("Backpack"))
  assert.ok(same.score >= settings.strong)
  assert.ok(blue.evidence_score < settings.cutoff, String(blue.evidence_score))
  assert.ok(phone.evidence_score < settings.cutoff, String(phone.evidence_score))
  assert.deepEqual(matchConflicts(blue.factors), [{ factor: "color", label: "Different colour" }])
  assert.deepEqual(matchConflicts(phone.factors), [{ factor: "item", label: "Different item type" }])
  assert.ok(dark.evidence_score >= settings.cutoff && dark.evidence_score < same.evidence_score)
  assert.ok(strongestMatchFactors(dark.factors).some(({ label }) => label === "Similar colour"))
  assert.deepEqual(matchConflicts(unknown.factors), [])
})

test("equal wording helps but is not required, and few details never make a strong match", async (t) => {
  const { add, rank, settings } = await rankerFixture(t)
  const lost = await add("Lost", "Umbrella", "Lost today")
  const plain = await rank(lost, await add("Found", "Umbrella", "Lost today"))
  assert.equal(plain.evidence_score, 1)
  assert.ok(plain.score < settings.strong, "Item type and wording alone say little")
  const other = await add("Lost", "Red umbrella", "Wooden handle")
  const reworded = await rank(other, await add("Found", "Red parasol", "Curved grip", { text: 0.7 }))
  const repeated = await rank(other, await add("Found", "Red umbrella", "Wooden handle", { text: 0.7 }))
  assert.ok(repeated.evidence_score > reworded.evidence_score)
  assert.ok(reworded.evidence_score >= settings.cutoff)
})

test("a wrong category lowers a pair a little, and place and time only change the order", async (t) => {
  const { add, rank, settings, bags, canteen } = await rankerFixture(t)
  const lost = await add("Lost", "Red flask", "Steel")
  const right = await rank(lost, await add("Found", "Red bottle", "Metal"))
  const wrong = await rank(lost, await add("Found", "Red bottle", "Metal", { category: bags }))
  const far = await rank(lost, await add("Found", "Red bottle", "Metal", { zone: canteen, at: "2026-11-20T10:00:00Z" }))
  const early = await rank(lost, await add("Found", "Red bottle", "Metal", { at: "2026-10-20T10:00:00Z" }))
  assert.equal(wrong.factors.category.value, settings.category.same_item)
  assert.ok(wrong.evidence_score < right.evidence_score && wrong.evidence_score >= settings.cutoff)
  assert.equal(far.evidence_score, right.evidence_score)
  assert.ok(far.score < right.score)
  assert.deepEqual(matchConflicts(early.factors), [{ factor: "time", label: "Found before it was lost" }])
  assert.ok(early.evidence_score < right.evidence_score)
})

test("a photo stands in for missing text in both directions", async (t) => {
  const { add, rank, settings, owner } = await rankerFixture(t)
  const lost = await add("Lost", "Navy bottle", "Loop lid")
  const foundPhoto = await add("Found", "", "", { photoOnly: true, photo: 0.64 })
  const weakPhoto = await add("Found", "", "", { photoOnly: true, photo: 0.52 })
  const pair = await rank(lost, foundPhoto)
  assert.ok(pair.evidence_score >= settings.cutoff)
  assert.ok(pair.score < settings.strong, "One signal is never a strong match")
  assert.equal(pair.factors.location, undefined)
  assert.deepEqual((await rank(foundPhoto, lost)).factors, pair.factors)
  assert.ok((await rank(lost, weakPhoto)).evidence_score < settings.cutoff)

  const lostPhoto = await add("Lost", "", "", { photoOnly: true, photo: 0.64 })
  const described = await add("Found", "Navy bottle", "Loop lid")
  assert.ok((await rank(lostPhoto, described)).factors.photoText.value > 0)
  const ownPhoto = await add("Found", "", "", { photoOnly: true, photo: 1, owner })
  assert.equal(await rank(lost, ownPhoto), undefined)
})

test("publishing rescores older suggestions in place and hides those that no longer qualify", async (t) => {
  const { query, add, owner } = await rankerFixture(t)
  const lost = await add("Lost", "Black flask", "Steel")
  const good = await add("Found", "Black bottle", "Metal", { text: 0.7 })
  const bad = await add("Found", "Blue bottle", "Plastic", { text: 0.7 })
  const kept = await add("Found", "White bottle", "Plastic", { text: 0.7 })
  for (const found of [good, bad, kept])
    await query(`INSERT INTO equista.match_candidates(lost_id,lost_revision,found_id,found_revision,model_version,ranker_version,score,evidence_score,factors)
      VALUES ($1,1,$2,1,equista.matching_model_version(),'combined-v2',0.7,0.6,'{}')`, [lost, found])
  const before = await query("SELECT id, found_id FROM equista.active_match_candidates")
  assert.equal(before.length, 3)
  const idOf = (found) => before.find((row) => row.found_id === found).id
  await query("SELECT equista.save_match_feedback($1,$2,$3,'confirmed',NULL)", [owner, lost, idOf(kept)])
  await query("SELECT equista.publish_matching_candidates($1,1)", [lost])
  const after = await query("SELECT id, found_id, ranker_version FROM equista.active_match_candidates ORDER BY ranker_version")
  assert.deepEqual(after, [
    { id: idOf(kept), found_id: kept, ranker_version: "combined-v2" },
    { id: idOf(good), found_id: good, ranker_version: "combined-v3" },
  ])
  const [recorded] = await query("SELECT ranker_version, band FROM equista.match_feedback")
  assert.deepEqual(recorded, { ranker_version: "combined-v2", band: "Strong" })
})

test("reports processed with the old attributes are redone without calling a provider", async (t) => {
  const { db, query, add } = await rankerFixture(t)
  const id = await add("Lost", "නිල් බෝතලය", "වානේ")
  const hidden = await add("Lost", "Blue flask", "Steel")
  await query("UPDATE equista.matching_jobs SET attributes='null', attribute_schema_version=1")
  await query("UPDATE equista.reports SET hidden=true, moderation_reason='Test' WHERE id=$1", [hidden])
  const store = createJobStore(async (strings, ...values) =>
    (await db.query(strings.reduce((sql, part, index) => sql + "$" + index + part), values)).rows)
  const jobs = await store.reserve()
  assert.equal(jobs.length, 1)
  await consume(jobs[0], store, {
    text: () => assert.fail("The stored embedding must be reused"),
    image: () => assert.fail("There is no photo"),
  })
  const [job] = await query("SELECT state, attributes, attribute_schema_version AS schema FROM equista.matching_jobs WHERE report_id=$1", [id])
  assert.deepEqual(job, { state: "complete", schema: 2, attributes: reportAttributes("නිල් බෝතලය", "වානේ") })
  assert.equal(job.attributes.item, "bottle")
  assert.deepEqual(await store.reserve(), [])
})

test("ranking stays quick with 5,000 open reports", async (t) => {
  const { db, query, add } = await rankerFixture(t)
  const lost = await add("Lost", "Black backpack", "Two pockets")
  await db.exec(`
    CREATE TEMP TABLE bulk AS SELECT n, gen_random_uuid() AS id FROM generate_series(1,5000) n;
    INSERT INTO equista.reports(id,owner_id,kind) SELECT id,(SELECT id FROM equista.profiles LIMIT 1),
      CASE WHEN n%2=1 THEN 'Lost' ELSE 'Found' END::equista.report_kind FROM bulk;
    INSERT INTO equista.report_revisions(report_id,revision,category_id,zone_id,event_at,title,safe_summary,private_details)
      SELECT b.id,1,(SELECT id FROM equista.categories WHERE slug='bags'),(SELECT id FROM equista.zones WHERE slug='library'),
        timestamptz '2026-11-01'+n*interval '1 minute',
        (ARRAY['Black backpack','Blue water bottle','Red umbrella','White phone'])[1+n%4],'Found near the gate number '||n,'' FROM bulk b;
    INSERT INTO equista.report_embeddings(report_id,revision,modality,model_version,embedding)
      SELECT id,1,'text',equista.matching_model_version(),
        (SELECT array_agg(sin(n*d)) FROM generate_series(1,512) d)::public.vector FROM bulk;
    UPDATE equista.matching_jobs SET state='complete',
      attributes='{"schema":2,"item":"backpack","itemGroup":"bag","items":["backpack"],"colors":["black"],"materials":[],"shape":null,"features":["pocket"]}'
      WHERE report_id IN (SELECT id FROM bulk);
    ANALYZE;`)
  await query("SELECT count(*) FROM equista.rank_matches($1)", [lost])
  const started = performance.now()
  const rows = await query("SELECT * FROM equista.rank_matches($1)", [lost])
  const elapsed = performance.now() - started
  t.diagnostic(`${rows.length} pairs ranked in ${Math.round(elapsed)} ms`)
  assert.equal(rows.length, 2500)
  assert.ok(elapsed < 3000, `${elapsed} ms`)
})
