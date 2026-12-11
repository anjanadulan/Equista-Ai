import assert from "node:assert/strict"
import { randomUUID } from "node:crypto"
import test from "node:test"
import { deskTestKeySql, deskTestPinSql } from "./desk-fixtures.mjs"
import { freshDatabase } from "./db-fixture.mjs"

test("retention and account privacy against the migrated schema", async (t) => {
  const db = await freshDatabase()
  t.after(() => db.close())
  const rows = async (sql, args = []) => (await db.query(sql, args)).rows
  const value = async (sql, args) => (await rows(sql, args))[0]?.value
  const [owner, other, finder, staff, category, zone] = Array.from({ length: 6 }, randomUUID)
  await rows(
    "INSERT INTO equista.profiles (id, display_name, role) VALUES ($1,'Owner','Reporter'),($2,'Other','Reporter'),($3,'Finder','Reporter'),($4,'Staff','Custodian')",
    [owner, other, finder, staff]
  )
  await rows("INSERT INTO equista.categories (id, slug, name) VALUES ($1,'bags','Bags')", [category])
  await rows("INSERT INTO equista.zones (id, slug, name) VALUES ($1,'lab','Lab')", [zone])

  async function report(actor, kind, days, photo = null, details = "Private detail") {
    const id = randomUUID()
    await db.transaction(async (tx) => {
      await tx.query("INSERT INTO equista.reports (id, owner_id, kind) VALUES ($1,$2,$3)", [id, actor, kind])
      await tx.query(
        `INSERT INTO equista.report_revisions
          (report_id, revision, category_id, zone_id, event_at, title, safe_summary, private_details, created_at)
          VALUES ($1,1,$2,$3,now(),'Canvas bag','Blue bag',$4,now() - make_interval(days => $5))`,
        [id, category, zone, details, days]
      )
      if (photo) {
        await tx.query(
          "INSERT INTO equista.report_photos (report_id, revision, object_key, content_type, byte_size) VALUES ($1,1,$2,'image/webp',100)",
          [id, photo]
        )
      }
    })
    return id
  }

  async function claim(actor, found, lost = null, byte = "ab") {
    const id = randomUUID()
    const result = await value(
      `SELECT equista.submit_claim($1,$2,$3,$4,NULL,NULL,decode(repeat($5,17),'hex'),
        substring(uuid_send($2::uuid) for 12),1) AS value`,
      [actor, id, found, lost, byte]
    )
    assert.equal(result, "saved")
    return id
  }

  const transition = (actor, id, status) =>
    value("SELECT equista.transition_report($1,$2,1,$3) AS value", [actor, id, status])
  const reportStatus = (id) => value("SELECT status AS value FROM equista.reports WHERE id=$1", [id])
  const mark = () => value("SELECT equista.mark_photos_for_purge(25) AS value")
  const take = () => rows("SELECT * FROM equista.take_photo_purges(25)")
  const approve = (id, lost = null) =>
    value(`SELECT equista.decide_claim($1,$2,'approve','Proof confirmed',1,$3,$4,${deskTestKeySql}) AS value`, [staff, id, lost, lost !== null])
  const withdraw = (actor, id) => value("SELECT equista.withdraw_claim($1,$2) AS value", [actor, id])
  const remove = (actor) => value("SELECT equista.delete_account($1) AS value", [actor])

  await t.test("closes stale reports with a system audit and removes active matching results", async () => {
    const stale = await report(owner, "Lost", 61)
    const fresh = await report(other, "Found", 1)
    const locked = await report(finder, "Found", 61)
    assert.equal(await approve(await claim(other, locked)), "saved")
    await rows(
      `INSERT INTO equista.match_candidates
        (lost_id,lost_revision,found_id,found_revision,model_version,ranker_version,score,evidence_score,factors)
        VALUES ($1,1,$2,1,equista.matching_model_version(),'test',0.99,0.99,'{}')`,
      [stale, fresh]
    )
    assert.equal(await value("SELECT count(*)::int AS value FROM equista.active_match_candidates WHERE lost_id=$1", [stale]), 1)
    assert.equal(await value("SELECT equista.close_stale_reports(25) AS value"), 1)
    assert.equal(await value("SELECT equista.close_stale_reports(25) AS value"), 0)
    assert.equal(await reportStatus(stale), "Closed")
    assert.equal(await reportStatus(fresh), "Open")
    assert.equal(await reportStatus(locked), "Open")
    assert.equal(await value("SELECT count(*)::int AS value FROM equista.active_match_candidates WHERE lost_id=$1", [stale]), 0)
    assert.deepEqual(
      await rows("SELECT actor_id, outcome FROM equista.audit_events WHERE subject_id=$1 AND action='report_status_changed'", [stale]),
      [{ actor_id: null, outcome: { from: "Open", to: "Closed" } }]
    )
  })

  await t.test("delivers one reminder per eligible revision through the email delivery queue", async () => {
    const due = await report(owner, "Lost", 54)
    await report(owner, "Lost", 52)
    assert.equal(await value("SELECT equista.send_retention_reminders(25) AS value"), 1)
    assert.equal(await value("SELECT equista.send_retention_reminders(25) AS value"), 0)
    assert.deepEqual(await rows(
      "SELECT n.recipient_id,n.href FROM equista.notifications n JOIN equista.notification_deliveries o ON o.notification_id=n.id AND o.channel='email' WHERE n.kind='report_retention_reminder'"
    ), [{ recipient_id: owner, href: "/workspace/reports/" + due }])
  })

  await t.test("honors grace and pending claims, hides a marked photo, and leases retries until deletion", async () => {
    const fresh = await report(owner, "Found", 2, "photos/fresh.webp")
    const old = await report(owner, "Found", 45, "photos/old.webp")
    const pending = await claim(other, old)
    assert.equal(await transition(owner, fresh, "Closed"), "saved")
    assert.equal(await transition(owner, old, "Cancelled"), "saved")
    await rows("UPDATE equista.reports SET closed_at=now()-interval '31 days' WHERE id=$1", [old])
    assert.equal(await mark(), 0)
    assert.equal(await withdraw(other, pending), "saved")
    assert.equal(await mark(), 1)
    assert.equal(await mark(), 0)
    assert.deepEqual(await rows("SELECT * FROM equista.owned_report_photo($1,$2,1)", [owner, old]), [])
    assert.equal(await value("SELECT object_key AS value FROM equista.owned_report_photo($1,$2,1)", [owner, fresh]), "photos/fresh.webp")
    assert.deepEqual(await take(), [{ object_key: "photos/old.webp" }])
    assert.deepEqual(await take(), [])
    await rows("UPDATE equista.purged_photos SET retry_at=now()-interval '1 second' WHERE object_key='photos/old.webp'")
    assert.deepEqual(await take(), [{ object_key: "photos/old.webp" }])
    await rows("UPDATE equista.purged_photos SET retry_at=now()-interval '1 second',blob_deleted_at=now() WHERE object_key='photos/old.webp'")
    assert.deepEqual(await take(), [])
  })

  await t.test("exports only the actor's reports, revisions, claims, notifications and ledger", async () => {
    const own = await report(owner, "Lost", 1, null, "Mine revision 1")
    const found = await report(finder, "Found", 1, null, "Third party private details")
    const originalIds = (await rows("SELECT id FROM equista.reports WHERE owner_id=$1 ORDER BY id", [owner])).map((row) => row.id)
    const myClaim = await claim(owner, found, own, "ab")
    const anotherClaim = await claim(other, found, null, "cd")
    assert.equal(await value(
      `SELECT result AS value FROM equista.save_report_with_matching_consent(
        $1,$2,1,'Lost','Revised bag','Revised summary','Mine revision 2',$3,$4,now(),'keep',NULL,NULL,false,NULL)`,
      [owner, own, category, zone]
    ), "saved")
    const ownNotice = await value("SELECT equista.create_notification($1,'test','My title','My notice','/workspace/inbox','mine') AS value", [owner])
    const otherNotice = await value("SELECT equista.create_notification($1,'test','Other title','Other notice','/workspace/inbox','other') AS value", [other])
    assert.equal(await approve(anotherClaim), "saved")
    const handover = randomUUID()
    assert.equal(await value(`SELECT equista.record_handover($1,$2,$3,'Completed',now(),NULL,
      ${deskTestPinSql("$2")},${deskTestKeySql}) AS value`, [staff, anotherClaim, handover]), "saved")
    await rows(
      "INSERT INTO equista.reward_ledger(handover_id,recipient_id,event,points,effective_at) VALUES ($1,$2,'return',10,now()),($1,$3,'reversal',-10,now())",
      [handover, owner, other]
    )
    const data = await value("SELECT equista.account_export($1) AS value", [owner])
    assert.equal(data.profile.id, owner)
    assert.deepEqual(data.reports.map((r) => r.id).sort(), originalIds)
    assert.deepEqual(data.reports.find((r) => r.id === own).revisions.map((r) => r.private_details), ["Mine revision 1", "Mine revision 2"])
    assert.deepEqual(data.claims.map((c) => c.id), [myClaim])
    assert.equal(data.claims[0].sealed_evidence.ciphertext, "ab".repeat(17))
    assert.ok(data.notifications.some((n) => n.id === ownNotice))
    assert.ok(!data.notifications.some((n) => n.id === otherNotice))
    assert.ok(!("dedupe_key" in data.notifications[0]))
    assert.deepEqual(data.reward_ledger.map((l) => l.points), [10])
  })

  await t.test("refuses active claimants and owners with approved claims", async () => {
    const found = await report(finder, "Found", 1, "photos/locked.webp")
    const pending = await claim(owner, found)
    assert.equal(await remove(owner), "active_claim")
    assert.equal(await approve(pending), "saved")
    assert.equal(await remove(owner), "active_claim")
    assert.equal(await remove(finder), "active_claim")
    assert.equal(await reportStatus(found), "Open")
    assert.equal(await mark(), 0)
    assert.equal(await value("SELECT equista.decide_claim($1,$2,'revoke','Review complete',NULL,NULL,false) AS value", [staff, pending]), "saved")
  })

  await t.test("account deletion removes the actor's notifications, their deliveries and dismissed watches", async () => {
    const leaver = randomUUID()
    const listing = await report(finder, "Found", 1)
    await rows("INSERT INTO equista.profiles (id, display_name, role) VALUES ($1,'Leaver','Reporter')", [leaver])
    await rows("INSERT INTO equista.campus_watches(actor_id,category_id) VALUES ($1,$2)", [leaver, category])
    const notice = await value("SELECT equista.create_notification($1,'test','Leaver title','Leaver notice','/workspace/inbox','leaver') AS value", [leaver])
    await rows("INSERT INTO equista.dismissed_watch_listings(actor_id,report_id) VALUES ($1,$2)", [leaver, listing])
    assert.equal(await value("SELECT count(*)::int AS value FROM equista.notification_deliveries WHERE notification_id=$1", [notice]), 1)
    assert.equal(await remove(leaver), "deleted")
    assert.equal(await value("SELECT count(*)::int AS value FROM equista.notifications WHERE recipient_id=$1", [leaver]), 0)
    assert.equal(await value("SELECT count(*)::int AS value FROM equista.notification_deliveries WHERE notification_id=$1", [notice]), 0)
    assert.equal(await value("SELECT count(*)::int AS value FROM equista.dismissed_watch_listings WHERE actor_id=$1", [leaver]), 0)
  })

  await t.test("cancels, anonymises, clears participation and queues photos while preserving history", async () => {
    const owned = await report(owner, "Lost", 1, "photos/deleted-account.webp")
    await rows("INSERT INTO equista.reward_participants(profile_id) VALUES ($1)", [owner])
    await rows("INSERT INTO equista.campus_watches(actor_id,category_id) VALUES ($1,$2)", [owner, category])
    assert.equal(await remove(owner), "deleted")
    assert.equal(await reportStatus(owned), "Cancelled")
    assert.equal(await value("SELECT display_name AS value FROM equista.profiles WHERE id=$1 AND deleted_at IS NOT NULL", [owner]), "Deleted user")
    assert.equal(await value("SELECT equista.account_export($1) AS value", [owner]), null)
    assert.equal(await value("SELECT count(*)::int AS value FROM equista.reward_participants WHERE profile_id=$1", [owner]), 0)
    assert.equal(await value("SELECT count(*)::int AS value FROM equista.campus_watches WHERE actor_id=$1", [owner]), 0)
    assert.equal(await value("SELECT count(*)::int AS value FROM equista.reward_ledger WHERE recipient_id=$1", [owner]), 1)
    assert.equal(await value("SELECT actor_id AS value FROM equista.audit_events WHERE subject_id=$1 AND action='report_status_changed'", [owned]), owner)
    assert.ok(await mark() >= 1)
    assert.ok((await take()).some((row) => row.object_key === "photos/deleted-account.webp"))
    assert.equal(await remove(owner), "unavailable")
    await assert.rejects(rows("INSERT INTO equista.reward_participants(profile_id) VALUES ($1)", [owner]), /Profile is unavailable/)
  })
})
