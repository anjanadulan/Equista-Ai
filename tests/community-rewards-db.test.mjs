import assert from "node:assert/strict"
import { randomUUID } from "node:crypto"
import { readdir, readFile } from "node:fs/promises"
import test from "node:test"
import { PGlite } from "@electric-sql/pglite"
import { vector } from "@electric-sql/pglite-pgvector"
import { deskTestKeySql, deskTestPinSql } from "./desk-fixtures.mjs"

const migrations = new URL("../db/migrations/", import.meta.url)

test("verified-return recognition: transaction, identity, review, privacy and local-month boundaries", async (t) => {
  const db = await PGlite.create({ extensions: { vector } })
  t.after(() => db.close())
  const query = async (text, params = []) => (await db.query(text, params)).rows
  const value = async (text, params = []) =>
    Object.values((await query(text, params))[0])[0]
  await db.exec(
    'CREATE SCHEMA neon_auth; CREATE TABLE neon_auth."user"(id uuid PRIMARY KEY,email text,"emailVerified" boolean)'
  )
  for (const file of (await readdir(migrations)).sort()) {
    await db.exec(await readFile(new URL(file, migrations), "utf8"))
  }
  const actor = async (role = "Reporter", verified = true) => {
    const id = randomUUID()
    await query(
      "INSERT INTO equista.profiles(id,display_name,role) VALUES ($1,'Private full name',$2)",
      [id, role]
    )
    await query('INSERT INTO neon_auth."user" VALUES ($1,$2,$3)', [
      id,
      id + "@student.nibm.lk",
      verified,
    ])
    return id
  }
  const owner = await actor(),
    staff = await actor("Custodian"),
    admin = await actor("Administrator")
  const finders = await Promise.all(Array.from({ length: 5 }, () => actor()))
  const category = await value(
    "INSERT INTO equista.categories(slug,name) VALUES ('bag','Bag') RETURNING id"
  )
  const zone = await value(
    "INSERT INTO equista.zones(slug,name) VALUES ('library','Library') RETURNING id"
  )
  const impact = (id) => value("SELECT equista.reward_dashboard($1)", [id])
  const participate = (id, on) =>
    value("SELECT equista.set_reward_participation($1,$2)", [id, on])
  const review = (id, h, d) =>
    value("SELECT equista.review_reward($1,$2,$3)", [id, h, d])
  const latest = () => value("SELECT count(*)::int FROM equista.reward_ledger")
  const makeClaim = async (finder, approver = staff) => {
    const report = randomUUID(),
      claim = randomUUID()
    assert.equal(
      await value(
        `SELECT result FROM equista.save_report_with_matching_consent(
        $1,$2,NULL,'Found','Red bag','Canvas bag','Secret engraving',$3,$4,now(),'keep',NULL,NULL,false,NULL)`,
        [finder, report, category, zone]
      ),
      "saved"
    )
    const submit = (id) =>
      value(
        `SELECT equista.submit_claim($1,$2,$3,NULL,NULL,NULL,
      decode(repeat('ab',17),'hex'),substring(uuid_send($2::uuid) for 12),1)`,
        [id, claim, report]
      )
    assert.equal(await submit(finder), "unavailable")
    assert.equal(await submit(owner), "saved")
    if (approver === finder)
      await query("UPDATE equista.profiles SET role='Custodian' WHERE id=$1", [
        finder,
      ])
    assert.equal(
      await value(
        `SELECT equista.decide_claim($1,$2,'approve','Verified',1,NULL,false,${deskTestKeySql})`,
        [approver, claim]
      ),
      approver === finder ? "unavailable" : "saved"
    )
    if (approver === finder) {
      // Exercise the reward trigger against a pre-0015 approval by the finder.
      await db.transaction(async (tx) => {
        await tx.query("SELECT set_config('equista.actor_id',$1,true)", [finder])
        await tx.query(
          "UPDATE equista.claims SET status='Approved', decision_reason='Verified' WHERE id=$1",
          [claim]
        )
        await tx.query(`SELECT equista.issue_handover_code($1,${deskTestKeySql})`, [claim])
      })
      await query("UPDATE equista.profiles SET role='Reporter' WHERE id=$1", [
        finder,
      ])
    }
    return claim
  }
  const complete = (
    claim,
    attempt = randomUUID(),
    date = null,
    custodian = staff,
    outcome = "Completed"
  ) =>
    value(
      `SELECT equista.record_handover($1,$2,$3,$4,coalesce($5::timestamptz,now()),'staff confirmation',
        ${deskTestPinSql("$2")},${deskTestKeySql})`,
      [custodian, claim, attempt, outcome, date]
    )
  const give = async (finder, date = null) => {
    const claim = await makeClaim(finder),
      attempt = randomUUID()
    assert.equal(await complete(claim, attempt, date), "saved")
    return attempt
  }

  assert.deepEqual(await impact(finders[0]), { enabled: false })
  assert.equal(await participate(finders[0], true), false)
  await give(finders[0])
  assert.equal(await latest(), 0, "disabled campus must not accrue points")
  await db.exec("UPDATE equista.reward_policy SET enabled=true")
  const initial = await impact(finders[0])
  assert.equal(initial.points, 0)
  assert.deepEqual(initial.history, [])
  assert.equal(initial.optedIn, false)
  assert.equal(initial.alias, null)
  assert.equal((await impact(admin)).points, 0)
  assert.deepEqual(await impact(randomUUID()), { enabled: false })
  assert.equal(await participate(staff, true), true)

  const claim = await makeClaim(finders[0]),
    key = randomUUID()
  assert.equal(
    await complete(claim, randomUUID(), null, staff, "Incomplete"),
    "saved"
  )
  assert.equal(await latest(), 0)
  await db.exec("BEGIN")
  assert.equal(await complete(claim, key), "saved")
  assert.equal(await latest(), 1)
  await db.exec("ROLLBACK")
  assert.equal(
    await latest(),
    0,
    "rolling back physical return must undo its credit"
  )
  assert.equal(await complete(claim, key), "saved")
  assert.equal(await complete(claim, key), "saved")
  assert.equal(await complete(claim, randomUUID()), "saved")
  assert.equal(await latest(), 1)
  assert.deepEqual((await impact(owner)).history, [])
  assert.deepEqual(
    (await impact(finders[0])).badges.map((b) => b.earned),
    [true, false]
  )
  const noEmail = await actor("Reporter", false)
  await give(noEmail)
  assert.equal(await latest(), 1)
  const selfApprover = await actor()
  await complete(await makeClaim(selfApprover, selfApprover))
  assert.equal(
    await latest(),
    1,
    "a finder cannot approve their own credit then switch role"
  )
  const selfRecorder = await actor(),
    selfClaim = await makeClaim(selfRecorder)
  await query("UPDATE equista.profiles SET role='Custodian' WHERE id=$1", [
    selfRecorder,
  ])
  assert.equal(
    await complete(selfClaim, randomUUID(), null, selfRecorder),
    "unavailable"
  )
  assert.equal(
    await latest(),
    1,
    "the person recording the handover cannot receive its credit"
  )

  const boundary = await value(
    "SELECT (date_trunc('month', now() AT TIME ZONE 'Asia/Colombo') AT TIME ZONE 'Asia/Colombo')::text"
  )
  const before = await value(
    "SELECT ($1::timestamptz - interval '1 microsecond')::text",
    [boundary]
  )
  await give(finders[0], before)
  await give(finders[0], boundary)
  const afterBoundary = await impact(finders[0])
  assert.equal(afterBoundary.returns, 3)
  assert.equal(
    afterBoundary.campus.returns,
    2,
    "previous local month is excluded, exact boundary included"
  )
  await give(finders[0])
  await give(finders[0])
  assert.deepEqual(
    (await impact(finders[0])).badges.map((b) => b.earned),
    [true, true]
  )
  for (const finder of finders.slice(1)) await give(finder)
  for (const finder of finders.slice(0, 4))
    assert.equal(await participate(finder, true), true)
  assert.deepEqual(
    (await impact(owner)).board,
    [],
    "suppress a board with four eligible opt-ins"
  )
  assert.equal(await participate(owner, true), true)
  assert.deepEqual(
    (await impact(owner)).board,
    [],
    "an opt-in with no current contribution is not a cohort member"
  )
  assert.equal(await participate(finders[4], true), true)
  const published = await impact(owner)
  assert.equal(published.boardVisible, true)
  assert.deepEqual(
    published.board.map((b) => b.rank),
    [1, 2, 2, 2, 2]
  )
  assert.deepEqual(
    published.board.map((b) => b.points),
    [40, 10, 10, 10, 10]
  )
  for (const b of published.board) {
    assert.deepEqual(Object.keys(b).sort(), [
      "alias",
      "badge",
      "points",
      "rank",
    ])
    assert.match(b.alias, /^Campus Owl [A-F0-9]{12}$/)
  }
  assert.equal(await participate(finders[4], false), true)
  assert.deepEqual((await impact(owner)).board, [])
  assert.equal((await impact(finders[4])).alias, null)
  assert.equal(
    (await impact(owner)).campus.returns,
    8,
    "an opt-out does not remove a campus return"
  )

  assert.equal(await review(owner, key, "dispute"), "unavailable")
  assert.equal(await review(staff, key, "dispute"), "unavailable")
  assert.equal(await review(admin, key, "reverse"), "conflict")
  assert.equal(await review(admin, key, "dispute"), "saved")
  const held = await impact(finders[0])
  assert.equal(held.points, 40)
  assert.equal(held.campus.returns, 7)
  assert.equal(held.history.filter((x) => x.status === "disputed").length, 1)
  assert.deepEqual(
    held.badges.map((b) => b.earned),
    [true, false]
  )
  assert.equal(await review(admin, key, "restore"), "saved")
  assert.equal((await impact(finders[0])).points, 50)
  assert.equal(await review(admin, key, "dispute"), "saved")
  assert.equal(await review(admin, key, "reverse"), "saved")
  assert.equal(await review(admin, key, "reverse"), "saved")
  assert.equal(await review(admin, key, "restore"), "conflict")
  const reversed = await impact(finders[0])
  assert.equal(reversed.points, 40)
  assert.equal(
    reversed.history.filter((x) => x.kind === "reversal" && x.points === -10)
      .length,
    1
  )
  assert.equal(
    await value(
      "SELECT count(*)::int FROM equista.audit_events WHERE action='reward_review'"
    ),
    4
  )
  await assert.rejects(
    db.exec("UPDATE equista.reward_ledger SET points=points"),
    /append-only/
  )
  await assert.rejects(
    db.exec("DELETE FROM equista.reward_ledger"),
    /append-only/
  )
})
