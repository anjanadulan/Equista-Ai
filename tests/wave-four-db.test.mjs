import assert from "node:assert/strict"
import { randomUUID } from "node:crypto"
import { readdir, readFile } from "node:fs/promises"
import test from "node:test"
import { PGlite } from "@electric-sql/pglite"
import { vector } from "@electric-sql/pglite-pgvector"

const migrationDir = new URL("../db/migrations/", import.meta.url)
const embedding = JSON.stringify([1, ...Array(511).fill(0)])

test("atomic intent, photo consent, retry cache, stale fencing and authorized replay", async () => {
  const db = await PGlite.create({ extensions: { vector } })
  const [actor, admin, category, zone, legacy, id, photoId] = Array.from(
    { length: 7 },
    () => randomUUID()
  )
  const photo = "reports/" + photoId + "/" + randomUUID() + ".webp"
  const run = async (query, values = [], column) => {
    const { rows } = await db.query(query, values)
    return column ? rows[0]?.[column] : rows
  }
  const apply = async (file) =>
    db.exec(await readFile(new URL(file, migrationDir), "utf8"))
  const save = async (report, revision, title, mode = "keep", approved) => {
    const args = [
      actor,
      report,
      revision,
      title,
      category,
      zone,
      mode,
      mode === "replace" ? photo : null,
      mode === "replace" ? 8 : null,
    ]
    if (approved !== undefined) args.push(approved)
    const [row] = await run(
      `SELECT * FROM equista.save_report(
      $1, $2, $3, 'Lost', $4, 'Blue bottle', 'secret proof', $5, $6,
      '2026-11-01T02:30:00Z', $7, $8, $9${args.length === 10 ? ", $10" : ""})`,
      args
    )
    return row
  }
  const jobFor = async (report, revision = 1) =>
    (
      await run(
        "SELECT * FROM equista.matching_jobs WHERE report_id=$1 AND revision=$2",
        [report, revision]
      )
    )[0]
  const reserve = () => run("SELECT * FROM equista.reserve_matching_jobs()")
  const claim = (job) =>
    run("SELECT * FROM equista.claim_matching_job($1,$2)", [
      job.id,
      job.attempt_token,
    ])
  const stage = (job, name, value) =>
    run(
      "SELECT equista.checkpoint_matching_job($1,$2,$3,$4) AS result",
      [job.id, job.attempt_token, name, value],
      "result"
    )
  const finish = (job, code, retryable) =>
    run(
      "SELECT equista.finish_matching_job($1,$2,$3,$4) AS result",
      [job.id, job.attempt_token, code, retryable],
      "result"
    )

  try {
    for (const file of (await readdir(migrationDir)).sort()) {
      if (file < "0005") await apply(file)
    }
    await run(
      "INSERT INTO equista.profiles (id,display_name,role) VALUES ($1,'Reporter','Reporter'), ($2,'Admin','Administrator')",
      [actor, admin]
    )
    await run(
      "INSERT INTO equista.categories (id,slug,name) VALUES ($1,'bottles','Bottles')",
      [category]
    )
    await run(
      "INSERT INTO equista.zones (id,slug,name) VALUES ($1,'test','Test')",
      [zone]
    )
    await save(legacy, null, "Legacy bottle", "replace")
    await apply("0005_background_matching.sql")
    assert.equal((await jobFor(legacy)).state, "queued")
    assert.equal(
      await run(
        "SELECT matching_approved FROM equista.report_photos WHERE report_id=$1",
        [legacy],
        "matching_approved"
      ),
      false
    )
    assert.equal((await save(id, null, "Blue bottle")).result, "saved")
    assert.equal((await save(id, null, "Blue bottle")).result, "already_saved")
    assert.equal((await save(id, 1, "Blue bottle")).saved_revision, 1)
    assert.equal((await jobFor(id)).state, "queued")
    assert.deepEqual(
      await run(
        "SELECT id FROM equista.search_listings('blue bottle',NULL,NULL,NULL,$1,5,0)",
        [id]
      ),
      [{ id }]
    )

    let job = await jobFor(id)
    assert.ok((await reserve()).some((row) => row.job_id === job.id))
    assert.deepEqual(await reserve(), [])
    await run("SELECT equista.release_matching_job($1,$2)", [
      job.id,
      job.attempt_token,
    ])
    assert.ok((await reserve()).some((row) => row.job_id === job.id))
    const claims = await Promise.all([claim(job), claim(job)])
    const [input] = claims.flat()
    assert.equal(claims.flat().length, 1)
    assert.equal(input.photo_key, null)
    assert.equal(Object.hasOwn(input, "private_details"), false)
    assert.equal(await stage(job, "image", embedding), false)
    assert.equal(await stage(job, "text", embedding), true)
    assert.equal(await finish(job, "gpt_unavailable", true), true)
    const retry = await jobFor(id)
    assert.equal(retry.state, "queued")
    assert.notEqual(retry.attempt_token, job.attempt_token)
    assert.deepEqual(await claim(retry), [])
    await run(
      "UPDATE equista.matching_jobs SET ready_at=now(), dispatch_after=now() WHERE id=$1",
      [retry.id]
    )
    const [cached] = await claim(retry)
    assert.equal(cached.text_cached, true)
    assert.equal(await finish(retry, "gpt_config", false), true)

    const replay = (actorId) =>
      run(
        "SELECT equista.replay_matching_job($1,$2) AS result",
        [actorId, job.id],
        "result"
      )
    assert.equal(await replay(actor), false)
    assert.equal(await replay(admin), true)
    assert.equal(await replay(admin), false)
    assert.equal(
      await run(
        "SELECT actor_id FROM equista.audit_events WHERE action='matching.replay'",
        [],
        "actor_id"
      ),
      admin
    )
    job = await jobFor(id)
    assert.equal((await claim(job))[0].text_cached, true)
    assert.equal(await stage(retry, "attributes", "null"), false)
    assert.equal(await stage(job, "attributes", "null"), true)
    assert.equal(await finish(job, null, false), true)
    assert.equal((await jobFor(id)).state, "complete")
    assert.equal(
      await run(
        "SELECT count(*)::int AS count FROM equista.report_embeddings WHERE report_id=$1",
        [id],
        "count"
      ),
      1
    )

    await save(photoId, null, "With a photo", "replace", true)
    const first = await jobFor(photoId)
    assert.equal((await claim(first))[0].photo_key, photo)
    const photoAllowed = (job) =>
      run(
        "SELECT equista.matching_photo_eligible($1,$2) AS permitted",
        [job.id, job.attempt_token],
        "permitted"
      )
    assert.equal(await photoAllowed(first), true)
    assert.equal(await stage(first, "text", embedding), true)
    assert.equal(await stage(first, "image", embedding), true)
    assert.equal(await stage(first, "image", embedding), true)
    assert.deepEqual(
      await run(
        "SELECT modality FROM equista.report_embeddings WHERE report_id=$1 ORDER BY modality",
        [photoId]
      ),
      [{ modality: "image" }, { modality: "text" }]
    )
    assert.equal(
      (await save(photoId, 1, "With a photo", "keep", false)).saved_revision,
      2
    )
    assert.equal(await photoAllowed(first), false)
    assert.equal(await stage(first, "image", embedding), false)
    assert.equal((await jobFor(photoId)).state, "superseded")
    const second = await jobFor(photoId, 2)
    assert.equal((await claim(second))[0].photo_key, null)
    await run(
      "UPDATE equista.reports SET hidden=true, moderation_reason='review' WHERE id=$1",
      [photoId]
    )
    assert.equal((await jobFor(photoId, 2)).state, "paused")
    assert.equal(await stage(second, "text", embedding), false)
    await run("UPDATE equista.reports SET hidden=false WHERE id=$1", [photoId])
    const restored = await jobFor(photoId, 2)
    assert.equal(restored.state, "queued")
    assert.equal((await claim(restored)).length, 1)
    await run(
      "UPDATE equista.matching_jobs SET lease_until=now() WHERE id=$1",
      [restored.id]
    )
    await reserve()
    assert.notEqual(
      (await jobFor(photoId, 2)).attempt_token,
      restored.attempt_token
    )
    assert.equal(await stage(restored, "text", embedding), false)
    await run("SELECT equista.transition_report($1,$2,2,'Closed')", [
      actor,
      photoId,
    ])
    assert.equal((await jobFor(photoId, 2)).state, "superseded")

    await db.exec(`
      CREATE ROLE matching_worker_test;
      GRANT USAGE ON SCHEMA equista TO matching_worker_test;
      GRANT EXECUTE ON FUNCTION equista.reserve_matching_jobs(),
        equista.claim_matching_job(uuid, uuid) TO matching_worker_test;
      SET ROLE matching_worker_test;
    `)
    try {
      await reserve()
      assert.deepEqual(await claim(job), [])
      await assert.rejects(run("SELECT * FROM equista.matching_jobs"), {
        code: "42501",
      })
      await assert.rejects(replay(admin), { code: "42501" })
    } finally {
      await db.exec("RESET ROLE")
    }
  } finally {
    await db.close()
  }
})
