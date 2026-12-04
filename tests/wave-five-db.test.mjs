import assert from "node:assert/strict"
import { randomUUID } from "node:crypto"
import { readdir, readFile } from "node:fs/promises"
import test from "node:test"
import { PGlite } from "@electric-sql/pglite"
import { vector } from "@electric-sql/pglite-pgvector"
import { JINA_EMBEDDING_VERSION } from "../lib/matching/model.ts"

const migrations = new URL("../db/migrations/", import.meta.url)
const unit = JSON.stringify([1, ...Array(511).fill(0)])
const opposite = JSON.stringify([-1, ...Array(511).fill(0)])

test("matching completion publishes eligible, explained, revision-scoped suggestions once", async () => {
  const db = await PGlite.create({ extensions: { vector } })
  const query = async (sql, values = []) => (await db.query(sql, values)).rows
  const [owner, finder, other, category, wrongCategory, zone, farZone] =
    Array.from({ length: 7 }, randomUUID)
  try {
    const names = (await readdir(migrations)).sort()
    const apply = async (name) =>
      db.exec(await readFile(new URL(name, migrations), "utf8"))
    for (const name of names.filter((name) => name < "0006")) await apply(name)
    await query(
      "INSERT INTO equista.profiles (id, display_name) VALUES ($1,'Owner'), ($2,'Finder'), ($3,'Other')",
      [owner, finder, other]
    )
    await query(
      "INSERT INTO equista.categories (id,slug,name) VALUES ($1,'bags','Bags'), ($2,'bottles','Bottles')",
      [category, wrongCategory]
    )
    await query(
      "INSERT INTO equista.zones (id,slug,name) VALUES ($1,'lab','Lab'), ($2,'garden','Garden')",
      [zone, farZone]
    )

    const legacy = randomUUID()
    await query(
      `SELECT * FROM equista.save_report($1,$2,NULL,'Lost','Legacy photo','Black backpack','',
      $3,$4,'2026-11-01T02:30:00Z','replace',$5,8,true)`,
      [other, legacy, category, zone, `reports/${legacy}/${randomUUID()}.webp`]
    )
    for (const name of names.filter((name) => name >= "0006")) await apply(name)
    assert.deepEqual(
      await query("SELECT equista.combined_match_cutoff()::float8 AS cutoff"),
      [{ cutoff: 0.46815 }]
    )
    const jobs = await query(
      "SELECT clip_version, state, id, attempt_token FROM equista.matching_jobs WHERE report_id=$1 ORDER BY state",
      [legacy]
    )
    const ready = jobs.find(
      (job) => job.clip_version === JINA_EMBEDDING_VERSION
    )
    assert.equal(ready.state, "queued")
    assert.equal(jobs.find((job) => job !== ready).state, "superseded")
    const [legacyClaim] = await query(
      "SELECT * FROM equista.claim_matching_job($1,$2)",
      [ready.id, ready.attempt_token]
    )
    assert.equal(legacyClaim.photo_key, null)
    assert.deepEqual(
      await query("SELECT equista.matching_photo_eligible($1,$2) AS eligible", [
        ready.id,
        ready.attempt_token,
      ]),
      [{ eligible: false }]
    )

    async function save(actor, kind, options = {}) {
      const {
        id = randomUUID(),
        revision = null,
        photo = false,
        title = "Black nylon backpack",
        summary = "Nylon backpack with a zipper",
        categoryId = category,
        zoneId = zone,
        time = "2026-11-01T02:30:00Z",
      } = options
      const [result] = await query(
        `SELECT * FROM equista.save_report_with_matching_consent(
        $1,$2,$3,$4,$5,$14,'private identifying detail',
        $6,$7,$8,$9,$10,$11,$12,$13)`,
        [
          actor,
          id,
          revision,
          kind,
          title,
          categoryId,
          zoneId,
          time,
          photo ? "replace" : "remove",
          photo ? `reports/${id}/${randomUUID()}.webp` : null,
          photo ? 8 : null,
          photo,
          JINA_EMBEDDING_VERSION,
          summary,
        ]
      )
      assert.equal(result.result, "saved")
      return id
    }

    async function complete(id, { embedding = unit } = {}) {
      const [job] = await query(
        `SELECT j.id, j.attempt_token FROM equista.matching_jobs j
        JOIN equista.reports r ON (r.id,r.current_revision)=(j.report_id,j.revision)
        WHERE r.id=$1 AND j.clip_version=equista.matching_clip_version()`,
        [id]
      )
      const args = [job.id, job.attempt_token]
      const [claim] = await query(
        "SELECT * FROM equista.claim_matching_job($1,$2)",
        args
      )
      assert.ok(claim)
      for (const [stage, value] of [
        ["text", embedding],
        ["attributes", "null"],
        ...(claim.photo_key ? [["image", embedding]] : []),
      ]) {
        const [{ saved }] = await query(
          "SELECT equista.checkpoint_matching_job($1,$2,$3,$4) AS saved",
          [...args, stage, value]
        )
        assert.equal(saved, true)
      }
      const [{ finished }] = await query(
        "SELECT equista.finish_matching_job($1,$2,NULL,false) AS finished",
        args
      )
      assert.equal(finished, true)
      return args
    }

    const lost = await save(owner, "Lost", { photo: true })
    const found = await save(finder, "Found", { photo: true })
    const noPhoto = await save(other, "Found", { time: "2026-11-01T03:30:00Z" })
    const differentZone = await save(other, "Found", {
      zoneId: farZone,
      time: "2026-11-02T02:30:00Z",
    })
    const weak = await save(finder, "Found", {
      title: "Leather wallet",
      summary: "Brown leather",
    })
    const different = await save(finder, "Found", { categoryId: wrongCategory })
    const sameType = await save(finder, "Lost", {
      categoryId: wrongCategory,
      title: "Ceramic mug",
      summary: "Glazed handle",
    })
    await complete(found)
    await complete(weak, { embedding: opposite })
    const token = await complete(lost)
    await complete(noPhoto)
    await complete(differentZone)
    await complete(different)
    await complete(sameType, { embedding: opposite })

    const candidates = (actor, source) =>
      query(
        `SELECT candidate_id, listing_id, score::float8, factors, summary
      FROM equista.report_suggestions($1,$2) ORDER BY score DESC, listing_id`,
        [actor, source]
      )
    const initial = await candidates(owner, lost)
    assert.deepEqual(
      initial.map((row) => row.listing_id),
      [found, noPhoto, differentZone, different]
    )
    assert.equal(initial[0].score, 1)
    assert.ok(Math.abs(initial[0].factors.image.weight - 0.16 / 0.84) < 1e-12)
    assert.equal(initial[1].factors.image, undefined)
    assert.ok(Math.abs(initial[1].factors.text.weight - 0.2 / 0.68) < 1e-12)
    assert.equal(initial[1].factors.location.value, 1)
    assert.ok(initial[1].factors.time.value < 1)
    assert.equal(initial[0].summary, "Nylon backpack with a zipper")
    assert.deepEqual(await candidates(other, lost), [])
    assert.equal((await candidates(finder, found))[0].listing_id, lost)
    const [distant] = await query(
      "SELECT score::float8, evidence_score::float8, factors FROM equista.score_matching_pairs($1) WHERE peer_id=$2",
      [lost, differentZone]
    )
    assert.equal(distant.factors.location.value, 0)
    assert.equal(distant.score, 0.915966)
    assert.equal(distant.evidence_score, 1)
    assert.deepEqual(
      await query(
        "SELECT candidate_id FROM equista.report_suggestions($1,$2,$3)",
        [owner, noPhoto, initial[0].candidate_id]
      ),
      []
    )

    const alerts = (actor) =>
      query(
        "SELECT id, candidate_id, read_at FROM equista.active_match_alerts WHERE recipient_id=$1 ORDER BY candidate_id",
        [actor]
      )
    const markRead = (actor, id) =>
      query("SELECT * FROM equista.read_match_alert($1,$2)", [actor, id])
    const alert = (await alerts(finder)).find(
      ({ candidate_id }) => candidate_id === initial[0].candidate_id
    )
    assert.equal((await alerts(owner)).length, 4)
    assert.equal((await alerts(other)).length, 2)
    assert.deepEqual(await markRead(other, alert.id), [])
    assert.equal((await markRead(finder, alert.id))[0].report_id, found)
    const read = (await alerts(finder)).find(({ id }) => id === alert.id)
    assert.ok(read.read_at)
    await markRead(finder, alert.id)
    assert.deepEqual(
      (await alerts(finder)).filter(({ id }) => id === alert.id),
      [read]
    )
    assert.deepEqual(
      await query(
        "SELECT equista.finish_matching_job($1,$2,NULL,false) AS finished",
        token
      ),
      [{ finished: false }]
    )

    await query(
      "UPDATE equista.reports SET hidden=true, moderation_reason='Test moderation' WHERE id=$1",
      [found]
    )
    assert.deepEqual(
      (await candidates(owner, lost)).map((row) => row.listing_id),
      [noPhoto, differentZone, different]
    )
    assert.ok((await alerts(finder)).every(({ id }) => id !== alert.id))
    assert.deepEqual(await markRead(finder, alert.id), [])
    assert.deepEqual(
      await query(
        "SELECT candidate_id FROM equista.report_suggestions($1,$2,$3)",
        [owner, lost, initial[0].candidate_id]
      ),
      []
    )
    await query("UPDATE equista.reports SET hidden=false WHERE id=$1", [found])
    await complete(found)
    assert.deepEqual(
      (await alerts(finder)).filter(({ id }) => id === alert.id),
      [read]
    )
    assert.equal(
      (await candidates(owner, lost))[0].candidate_id,
      initial[0].candidate_id
    )

    await save(owner, "Lost", {
      id: lost,
      revision: 1,
      title: "Updated backpack",
    })
    assert.deepEqual(await candidates(owner, lost), [])
    assert.deepEqual(await alerts(finder), [])
    await complete(lost)
    assert.equal((await alerts(finder)).length, 2)
    assert.ok((await alerts(finder)).every(({ id }) => id !== alert.id))
    await query("SELECT equista.transition_report($1,$2,1,'Closed')", [
      finder,
      found,
    ])
    assert.equal((await alerts(finder)).length, 1)
    await query("SELECT equista.transition_report($1,$2,1,'Cancelled')", [
      other,
      noPhoto,
    ])
    await query("SELECT equista.transition_report($1,$2,1,'Cancelled')", [
      other,
      differentZone,
    ])
    await query("SELECT equista.transition_report($1,$2,1,'Cancelled')", [
      finder,
      different,
    ])
    assert.deepEqual(await candidates(owner, lost), [])
    assert.deepEqual(await alerts(owner), [])
    const sameOwnerItem = {
      categoryId: wrongCategory,
      title: "Red flask",
      summary: "Steel flask",
    }
    const sameOwnerFound = await save(finder, "Found", sameOwnerItem)
    await complete(sameOwnerFound, { embedding: opposite })
    const sameOwnerLost = await save(finder, "Lost", sameOwnerItem)
    await complete(sameOwnerLost, { embedding: opposite })
    assert.equal((await alerts(finder)).length, 1)
  } finally {
    await db.close()
  }
})
