import assert from "node:assert/strict"
import { randomUUID } from "node:crypto"
import { readdir, readFile } from "node:fs/promises"
import test from "node:test"
import { PGlite } from "@electric-sql/pglite"
import { vector } from "@electric-sql/pglite-pgvector"
import { deskTestKeySql, deskTestPinSql } from "./desk-fixtures.mjs"

const migrations = new URL("../db/migrations/", import.meta.url)

test("Wave 6 claims from search and suggestions, staff actions and return invariants", async (t) => {
  const db = await PGlite.create({ extensions: { vector } })
  t.after(() => db.close())
  const query = async (sql, args = []) => (await db.query(sql, args)).rows
  const result = async (sql, args) => (await query(sql, args))[0].result
  await db.exec(`
    CREATE SCHEMA neon_auth;
    CREATE TABLE neon_auth."user" (id uuid PRIMARY KEY, email text, "emailVerified" boolean);
  `)
  for (const name of (await readdir(migrations)).sort())
    await db.exec(await readFile(new URL(name, migrations), "utf8"))

  const [
    claimant,
    finder,
    competitor,
    reviewer,
    admin,
    category,
    zone,
    lost,
    found,
  ] = Array.from({ length: 9 }, randomUUID)
  await query(
    `
    INSERT INTO equista.profiles (id, display_name, role) VALUES
      ($1,'Claimant','Reporter'), ($2,'Finder','Reporter'), ($3,'Other','Reporter'),
      ($4,'Reviewer','Custodian'), ($5,'Admin','Administrator');
  `,
    [claimant, finder, competitor, reviewer, admin]
  )
  await query(
    `INSERT INTO neon_auth."user" VALUES ($1,'other@student.nibm.lk',true)`,
    [competitor]
  )
  await query(
    "INSERT INTO equista.categories (id,slug,name) VALUES ($1,'bags','Bags')",
    [category]
  )
  await query(
    "INSERT INTO equista.zones (id,slug,name) VALUES ($1,'lab','Lab')",
    [zone]
  )

  async function report(id, owner, kind, revision = null) {
    const [row] = await query(
      `
      SELECT result FROM equista.save_report_with_matching_consent(
        $1,$2,$3,$4,'Black bag','Canvas backpack','Finder private detail',
        $5,$6,now() - interval '1 day','keep',NULL,NULL,false,NULL)
    `,
      [owner, id, revision, kind, category, zone]
    )
    return row.result
  }
  await report(lost, claimant, "Lost")
  await report(found, finder, "Found")

  const candidate = randomUUID()
  await query(
    `
    INSERT INTO equista.match_candidates
      (id,lost_id,lost_revision,found_id,found_revision,clip_version,ranker_version,score,evidence_score,factors)
    VALUES ($1,$2,1,$3,1,equista.matching_clip_version(),'combined-v1',0.99,0.99,'{}')
  `,
    [candidate, lost, found]
  )

  const submit = (
    actor,
    id,
    foundId,
    linked = null,
    source = null,
    suggestion = null
  ) =>
    result(
      `SELECT equista.submit_claim($1,$2,$3,$4,$5,$6,decode(repeat('aa',17),'hex'),
      substring(uuid_send($2::uuid) for 12),1) AS result`,
      [actor, id, foundId, linked, source, suggestion]
    )
  const decide = (
    actor,
    id,
    decision,
    foundRevision = null,
    lostRevision = null,
    verify = false
  ) =>
    result(
      `SELECT equista.decide_claim($1,$2,$3,'Decision text',$4,$5,$6,${deskTestKeySql}) AS result`,
      [actor, id, decision, foundRevision, lostRevision, verify]
    )
  const moderate = (actor, id, hidden, revision = 1) =>
    result(
      "SELECT equista.moderate_report($1,$2,$3,'Moderation text',$4) AS result",
      [actor, id, hidden, revision]
    )
  const handover = (actor, id, attempt, outcome) =>
    result(
      `SELECT equista.record_handover($1,$2,$3,$4,now(),'Handover text',${deskTestPinSql("$2")},${deskTestKeySql}) AS result`,
      [actor, id, attempt, outcome]
    )
  const state = async (id) =>
    (await query("SELECT status FROM equista.reports WHERE id = $1", [id]))[0]
      .status

  const main = randomUUID()
  const other = randomUUID()
  assert.equal(await submit(finder, randomUUID(), found), "unavailable")
  assert.equal(
    await submit(competitor, randomUUID(), found, lost, lost, candidate),
    "stale"
  )
  assert.equal(await moderate(reviewer, found, true), "saved")
  assert.equal(
    await submit(claimant, randomUUID(), found, lost, lost, candidate),
    "stale"
  )
  assert.deepEqual(
    await query(
      "SELECT id FROM equista.search_listings('',NULL,NULL,NULL,$1,10,0)",
      [found]
    ),
    []
  )
  assert.equal(await moderate(reviewer, found, false, 2), "saved")
  assert.equal(await moderate(reviewer, found, true, 1), "conflict")
  assert.equal(
    await submit(claimant, main, found, lost, lost, candidate),
    "saved"
  )
  assert.equal(
    await submit(claimant, main, found, lost, lost, candidate),
    "saved"
  )
  assert.equal(await submit(claimant, randomUUID(), found), "duplicate")
  assert.equal(await submit(competitor, other, found), "saved")

  for (const [actor, expected] of [
    [claimant, 1],
    [reviewer, 1],
    [admin, 0],
    [finder, 0],
  ]) {
    assert.equal(
      (
        await query("SELECT * FROM equista.read_claim_evidence($1,$2)", [
          actor,
          main,
        ])
      ).length,
      expected
    )
  }
  assert.equal(await decide(admin, main, "approve", 1, 1, true), "unavailable")
  assert.equal(await decide(reviewer, main, "approve", 2, 1, true), "stale")
  assert.equal(await decide(reviewer, main, "approve", 1, 1, true), "saved")
  assert.equal(await decide(reviewer, other, "approve", 1), "conflict")
  assert.equal(await decide(reviewer, main, "reject"), "conflict")

  const incomplete = randomUUID()
  assert.equal(
    await handover(reviewer, main, incomplete, "Incomplete"),
    "saved"
  )
  assert.equal(
    await handover(reviewer, main, incomplete, "Incomplete"),
    "saved"
  )
  assert.equal(await state(found), "Open")
  assert.equal(await moderate(reviewer, lost, true), "saved")
  const completed = randomUUID()
  assert.equal(await handover(reviewer, main, completed, "Completed"), "saved")
  assert.equal(await handover(reviewer, main, completed, "Completed"), "saved")
  assert.equal(
    await handover(reviewer, main, randomUUID(), "Completed"),
    "saved"
  )
  assert.equal(await state(found), "Closed")
  assert.equal(await state(lost), "Open")
  assert.equal(
    (await query("SELECT status FROM equista.claims WHERE id=$1", [other]))[0]
      .status,
    "Rejected"
  )
  assert.equal(
    (
      await query(
        "SELECT count(*)::int AS count FROM equista.handovers WHERE claim_id=$1",
        [main]
      )
    )[0].count,
    2
  )

  const secondFound = randomUUID()
  await report(secondFound, finder, "Found")
  assert.equal(await moderate(reviewer, lost, false, 2), "saved")
  const withdrawn = randomUUID()
  const revoked = randomUUID()
  const unverified = randomUUID()
  assert.equal(await submit(claimant, withdrawn, secondFound), "saved")
  assert.equal(
    await result("SELECT equista.withdraw_claim($1,$2) AS result", [
      competitor,
      withdrawn,
    ]),
    "unavailable"
  )
  assert.equal(
    await result("SELECT equista.withdraw_claim($1,$2) AS result", [
      claimant,
      withdrawn,
    ]),
    "saved"
  )
  assert.equal(await submit(claimant, revoked, secondFound, lost), "saved")
  assert.equal(await decide(reviewer, revoked, "approve", 1, 1, true), "saved")
  assert.equal(await decide(reviewer, revoked, "revoke"), "saved")
  assert.equal(
    await handover(reviewer, revoked, randomUUID(), "Completed"),
    "conflict"
  )
  assert.equal(await submit(claimant, unverified, secondFound, lost), "saved")
  assert.equal(
    await decide(reviewer, unverified, "approve", 1, 1, false),
    "saved"
  )
  assert.equal(
    await handover(reviewer, unverified, randomUUID(), "Completed"),
    "saved"
  )
  assert.equal(await state(lost), "Open")

  const thirdFound = randomUUID()
  const verified = randomUUID()
  await report(thirdFound, finder, "Found")
  assert.equal(await submit(claimant, verified, thirdFound, lost), "saved")
  assert.equal(await decide(reviewer, verified, "approve", 1, 1, true), "saved")
  assert.equal(
    await handover(reviewer, verified, randomUUID(), "Completed"),
    "saved"
  )
  assert.equal(await state(lost), "Closed")

  const assign = (actor, account, role, revision = 1) =>
    result("SELECT equista.assign_staff_role($1,$2,$3,$4) AS result", [
      actor,
      account,
      role,
      revision,
    ])
  assert.equal(await assign(admin, finder, "Custodian"), "unavailable")
  assert.equal(await assign(admin, admin, "Reporter"), "conflict")
  assert.equal(await assign(reviewer, competitor, "Custodian"), "unavailable")
  assert.equal(await assign(admin, competitor, "Custodian"), "saved")
  assert.equal(await assign(admin, competitor, "Reporter", 2), "saved")
  assert.equal(await assign(admin, competitor, "Custodian", 1), "conflict")
  assert.equal(
    (
      await query(
        "SELECT role, role_revision FROM equista.profiles WHERE id = $1",
        [competitor]
      )
    )[0].role,
    "Reporter"
  )
  const taxonomy = (actor, kind, id, action, name = null) =>
    result("SELECT equista.manage_taxonomy($1,$2,$3,$4,$5) AS result", [
      actor,
      kind,
      id,
      action,
      name,
    ])
  const newZone = randomUUID()
  assert.equal(
    await taxonomy(reviewer, "zones", newZone, "create", "Atrium"),
    "unavailable"
  )
  assert.equal(
    await taxonomy(admin, "zones", newZone, "create", "Atrium"),
    "saved"
  )
  assert.equal(
    await taxonomy(admin, "zones", newZone, "rename", "Main Atrium"),
    "saved"
  )
  assert.equal(await taxonomy(admin, "categories", category, "retire"), "saved")
  assert.equal(
    await taxonomy(admin, "categories", randomUUID(), "create", "BAGS"),
    "duplicate"
  )
  assert.equal(await report(randomUUID(), finder, "Found"), "category")
  assert.equal(
    (
      await query(
        "SELECT category_id FROM equista.report_revisions WHERE report_id=$1",
        [found]
      )
    )[0].category_id,
    category
  )

  const audit = await query(
    "SELECT actor_id, action, subject_type, outcome FROM equista.audit_events"
  )
  assert.equal(
    audit.filter((event) => event.action === "handover_recorded").length,
    4
  )
  assert.ok(
    audit.some(
      (event) => event.actor_id === admin && event.subject_type === "category"
    )
  )
  assert.ok(
    audit.some(
      (event) => event.actor_id === admin && event.action === "role_changed"
    )
  )
  assert.doesNotMatch(
    JSON.stringify(audit),
    /Decision text|Moderation text|Handover text|Finder private detail/
  )
})
