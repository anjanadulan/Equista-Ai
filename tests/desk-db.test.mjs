import assert from "node:assert/strict"
import { createHash, randomUUID } from "node:crypto"
import test from "node:test"
import { freshDatabase } from "./db-fixture.mjs"

const key = Buffer.alloc(32, 42)

test("custodian desk and handover codes", async (t) => {
  const db = await freshDatabase()
  t.after(() => db.close())

  const rows = async (sql, args) => (await db.query(sql, args)).rows
  const value = async (sql, args) => Object.values((await rows(sql, args))[0])[0]
  const [logger, reviewer, reporter, admin, category, zone, shelf, cabinet] =
    Array.from({ length: 8 }, randomUUID)
  await rows(`INSERT INTO equista.profiles (id,display_name,role) VALUES
    ($1,'Logger','Custodian'), ($2,'Reviewer','Custodian'), ($3,'Reporter','Reporter'), ($4,'Admin','Administrator')`,
  [logger, reviewer, reporter, admin])
  await db.exec(`INSERT INTO neon_auth."user" SELECT id, id::text || '@student.nibm.lk', true FROM equista.profiles;
    UPDATE equista.settings SET rewards_enabled = true;`)
  await rows("INSERT INTO equista.categories(id,slug,name) VALUES ($1,'bags','Bags')", [category])
  await rows("INSERT INTO equista.zones(id,slug,name) VALUES ($1,'lab','Lab')", [zone])
  const location = (actor, id, operation, name = null) => value(
    "SELECT equista.manage_desk_location($1,$2,$3,$4)", [actor, id, operation, name])
  const intake = (id, actor = logger, place = shelf) => value(`SELECT result FROM equista.save_desk_intake(
    $1,$2,'Black backpack','Canvas backpack','A private mark',$3,$4,now(),'keep',NULL,NULL,false,NULL,$5,'Private campus visitor')`,
  [actor, id, category, zone, place])
  const custody = (actor, id, event, place = null, note = null) => value(
    "SELECT equista.record_desk_event($1,$2,$3,$4,$5)", [actor, id, event, place, note])
  const submit = async (actor, found, lost = null) => {
    const id = randomUUID()
    assert.equal(await value(`SELECT equista.submit_claim($1,$2,$3,$4,NULL,NULL,
      decode(repeat('aa',17),'hex'),substring(uuid_send($2::uuid) for 12),1)`, [actor, id, found, lost]), "saved")
    return id
  }
  const decide = (actor, claim, decision = "approve") => value(
    "SELECT equista.decide_claim($1,$2,$3,'Verified',1,NULL,false,$4)", [actor, claim, decision, key])
  const handover = (actor, claim, pin, outcome = "Completed", attempt = randomUUID()) => value(
    "SELECT equista.record_handover($1,$2,$3,$4,now(),'Desk visit',$5,$6)", [actor, claim, attempt, outcome, pin, key])
  const codeRow = async (claim) => (await rows("SELECT * FROM equista.handover_codes WHERE claim_id = $1", [claim]))[0]
  const pinFor = ({ salt }) => String(createHash("sha256").update(`equista:handover:pin:${salt}`).update(key)
    .digest().readUInt32BE() % 1_000_000).padStart(6, "0")
  const tokenFor = ({ salt }) => createHash("sha256").update(`equista:handover:qr:${salt}`).update(key)
    .digest("hex").slice(0, 32)
  const forClaimant = (actor, claim) => rows(
    "SELECT * FROM equista.desk_handover_code_for_claimant($1,$2,$3)", [actor, claim, key])
  const scan = (actor, token) => rows("SELECT * FROM equista.desk_handover_scan($1,$2,$3)", [actor, token, key])
  const history = (id) => rows("SELECT event, actor_id, location_id, note FROM equista.desk_custody_events WHERE report_id=$1 ORDER BY id", [id])

  await t.test("intake uses the matching and search report path and keeps hander details private", async () => {
    assert.equal(await location(reporter, shelf, "add", "Shelf A"), "unavailable")
    assert.equal(await location(admin, shelf, "add", "Shelf A"), "saved")
    assert.equal(await location(logger, cabinet, "add", "Cabinet"), "saved")
    const id = randomUUID()
    assert.equal(await intake(id, reporter), "unavailable")
    assert.equal(await intake(id), "saved")
    assert.equal(await intake(id), "already_saved")
    assert.deepEqual(await rows("SELECT owner_id, equista.is_desk_report(id) AS in_desk_custody, kind FROM equista.reports WHERE id=$1", [id]),
      [{ owner_id: logger, in_desk_custody: true, kind: "Found" }])
    assert.equal(await value("SELECT count(*)::int FROM equista.matching_jobs WHERE report_id=$1", [id]), 1)
    const listing = await rows("SELECT * FROM equista.search_listings('',NULL,NULL,NULL,$1,1,0)", [id])
    assert.equal(listing[0].title, "Black backpack")
    assert.doesNotMatch(JSON.stringify(listing), /Private campus visitor|A private mark/)
    assert.equal(await value("SELECT handed_in_by FROM equista.desk_items WHERE report_id=$1", [id]), "Private campus visitor")
    assert.deepEqual(await history(id), [{ event: "received", actor_id: logger, location_id: shelf, note: null }])
  })

  await t.test("moves and disposal require shelf, age, reason and independent staff", async () => {
    const id = randomUUID()
    assert.equal(await intake(id), "saved")
    assert.equal(await custody(reporter, id, "moved", cabinet), "unavailable")
    assert.equal(await custody(logger, id, "moved", cabinet), "saved")
    assert.equal(await custody(reviewer, id, "donated", null, "Campus charity"), "not_due")
    await rows("UPDATE equista.desk_items SET received_at = now() - interval '91 days' WHERE report_id=$1", [id])
    assert.equal(await custody(logger, id, "disposed", null, "Unusable"), "independent_staff")
    assert.equal(await custody(reviewer, id, "disposed"), "invalid")
    assert.equal(await value("SELECT equista.transition_report($1,$2,1,'Closed')", [logger, id]), "desk_custody")
    const claim = await submit(reporter, id)
    assert.equal(await custody(reviewer, id, "disposed", null, "Unusable"), "active_claim")
    assert.equal(await decide(reviewer, claim, "reject"), "saved")
    assert.equal(await custody(reviewer, id, "donated", null, "Campus charity"), "saved")
    assert.equal(await value("SELECT status FROM equista.reports WHERE id=$1", [id]), "Closed")
    assert.equal(await custody(reviewer, id, "moved", shelf), "unavailable")
    assert.deepEqual((await history(id)).map(({ event, location_id, note }) => [event, location_id, note]), [
      ["received", shelf, null], ["moved", cabinet, null], ["donated", cabinet, "Campus charity"],
    ])
    assert.equal(await value(`SELECT count(*)::int FROM equista.audit_events WHERE subject_id=$1
      AND actor_id=$2 AND action='report_status_changed'`, [id, reviewer]), 1)
    await assert.rejects(rows("DELETE FROM equista.desk_custody_events WHERE report_id=$1", [id]), /append-only/)
  })

  // Older deletions cancelled the listing. It keeps that state.
  for (const [before, after] of [["Open", "Closed"], ["Cancelled", "Cancelled"]]) await t.test(`disposal policy applies to a held item after the logging account is deleted (${before})`, async () => {
    const formerLogger = randomUUID()
    const id = randomUUID()
    await rows("INSERT INTO equista.profiles (id,display_name,role) VALUES ($1,'Former custodian','Custodian')", [formerLogger])
    assert.equal(await intake(id, formerLogger), "saved")
    assert.equal(await value("SELECT equista.delete_account($1)", [formerLogger]), "deleted")
    assert.equal(await value("SELECT status FROM equista.reports WHERE id=$1", [id]), "Open")
    if (before === "Cancelled")
      assert.equal(await value("SELECT equista.apply_report_transition($1,$2,1,'Cancelled')", [reviewer, id]), "saved")
    await rows("UPDATE equista.desk_items SET received_at = now() - interval '45 days' WHERE report_id=$1", [id])
    assert.equal(await custody(reviewer, id, "disposed", null, "Damaged item"), "not_due")
    await db.exec("UPDATE equista.settings SET desk_disposal_days = 30 WHERE singleton")
    try {
      assert.equal(await custody(reviewer, id, "disposed", null, "Damaged item"), "saved")
      assert.equal((await history(id)).at(-1).event, "disposed")
      assert.equal(await value("SELECT status FROM equista.reports WHERE id=$1", [id]), after)
    } finally {
      await db.exec("UPDATE equista.settings SET desk_disposal_days = 90 WHERE singleton")
    }
  })

  await t.test("staff who claim an item decide no claim on it; without a claim the logger may approve and release", async () => {
    const id = randomUUID()
    assert.equal(await intake(id), "saved")
    const loggerClaim = await submit(logger, id)
    const claim = await submit(reporter, id)
    // Rejecting every other claim would leave the item to the custodian.
    for (const target of [loggerClaim, claim])
      for (const decision of ["approve", "reject"])
        assert.equal(await decide(logger, target, decision), "unavailable")
    assert.equal(await value("SELECT equista.withdraw_claim($1,$2)", [logger, loggerClaim]), "saved")
    assert.equal(await decide(logger, claim), "saved")
    const code = await codeRow(claim)
    const pin = pinFor(code)
    assert.match(pin, /^\d{6}$/)
    assert.deepEqual(Buffer.from(code.pin_hash),
      createHash("sha256").update(`equista:handover:verify:${code.salt}:${pin}`).update(key).digest())
    assert.deepEqual(Buffer.from(code.qr_hash), createHash("sha256").update(tokenFor(code)).digest())
    assert.deepEqual(Object.keys(code).sort(), ["attempts", "claim_id", "expires_at", "pin_hash", "qr_hash", "salt"])
    assert.equal((await forClaimant(reporter, claim))[0].pin, pin)
    assert.deepEqual(await forClaimant(logger, claim), [])
    assert.deepEqual(await forClaimant(admin, claim), [])
    assert.deepEqual(await scan(reporter, tokenFor(code)), [])
    assert.deepEqual(await scan(admin, tokenFor(code)), [])
    assert.deepEqual(await scan(logger, tokenFor(code)), [{ id: claim, pin }])
    assert.equal(await handover(logger, claim, null, "Incomplete"), "saved")
    assert.deepEqual((await history(id)).map((row) => row.event), ["received"])
    const attempt = randomUUID()
    assert.equal(await handover(logger, claim, pin, "Completed", attempt), "saved")
    assert.equal(await handover(logger, claim, pin, "Completed", attempt), "saved")
    assert.equal(await codeRow(claim), undefined)
    assert.deepEqual(await scan(logger, tokenFor(code)), [])
    assert.deepEqual((await history(id)).map((row) => [row.event, row.actor_id]), [["received", logger], ["released", logger]])
  })

  await t.test("desk items earn no finder credit even after an independent approval and handover", async () => {
    const id = randomUUID()
    assert.equal(await intake(id), "saved")
    const claim = await submit(reporter, id)
    assert.equal(await decide(reviewer, claim), "saved")
    const attempt = randomUUID()
    assert.equal(await handover(reviewer, claim, pinFor(await codeRow(claim)), "Completed", attempt), "saved")
    assert.equal(await value("SELECT count(*)::int FROM equista.reward_ledger WHERE handover_id=$1", [attempt]), 0)
  })

  await t.test("a wrong PIN locks after five failures, expiry and revocation invalidate it, regeneration replaces it", async () => {
    const id = randomUUID()
    assert.equal(await intake(id), "saved")
    const claim = await submit(reporter, id)
    assert.equal(await decide(reviewer, claim), "saved")
    const initial = await codeRow(claim)
    const pin = pinFor(initial)
    const wrong = pin === "000000" ? "000001" : "000000"
    for (let attempt = 1; attempt <= 5; attempt++) {
      assert.equal(await handover(reviewer, claim, wrong), attempt === 5 ? "pin_locked" : "pin_wrong")
      assert.equal((await codeRow(claim)).attempts, attempt)
    }
    assert.equal(await handover(reviewer, claim, pin), "pin_locked")
    assert.deepEqual(await scan(reviewer, tokenFor(initial)), [])
    const rotate = (actor) => value("SELECT equista.regenerate_handover_code($1,$2,$3)", [actor, claim, key])
    assert.equal(await rotate(reporter), "unavailable")
    assert.equal(await rotate(reviewer), "saved")
    const fresh = await codeRow(claim)
    assert.notEqual(fresh.salt, initial.salt)
    assert.notDeepEqual(fresh.qr_hash, initial.qr_hash)
    assert.notEqual(pinFor(fresh), pin)
    assert.deepEqual(await scan(reviewer, tokenFor(initial)), [])
    assert.deepEqual(await scan(reviewer, tokenFor(fresh)), [{ id: claim, pin: pinFor(fresh) }])
    assert.equal(await handover(reviewer, claim, pin), "pin_wrong")
    await rows("UPDATE equista.handover_codes SET expires_at = now() - interval '1 second' WHERE claim_id=$1", [claim])
    assert.equal(await handover(reviewer, claim, pinFor(fresh)), "pin_expired")
    assert.equal(await decide(reviewer, claim, "revoke"), "saved")
    assert.equal(await codeRow(claim), undefined)
    assert.equal(await handover(reviewer, claim, pinFor(fresh)), "conflict")
    assert.equal(await value(`SELECT count(*)::int FROM equista.audit_events WHERE subject_id=$1
      AND actor_id=$2 AND action='handover_code_regenerated'`, [claim, reviewer]), 1)
  })
})
