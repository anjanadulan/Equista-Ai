import assert from "node:assert/strict"
import { randomUUID } from "node:crypto"
import test from "node:test"
import { deskTestKeySql, deskTestPinSql } from "./desk-fixtures.mjs"
import { freshDatabase } from "./db-fixture.mjs"

test("an item reported online is brought to the desk, received and collected", async (t) => {
  const db = await freshDatabase()
  t.after(() => db.close())
  const rows = async (sql, args) => (await db.query(sql, args)).rows
  const value = async (sql, args) => Object.values((await rows(sql, args))[0])[0]
  const [staff, colleague, finder, owner, admin, category, zone, shelf, oldShelf, otherShelf] =
    Array.from({ length: 10 }, randomUUID)
  await rows(`INSERT INTO equista.profiles (id,display_name,role) VALUES ($1,'Staff','Custodian'),
    ($2,'Colleague','Custodian'), ($3,'Finder','Reporter'), ($4,'Owner','Reporter'), ($5,'Admin','Administrator')`,
  [staff, colleague, finder, owner, admin])
  await db.exec(`INSERT INTO neon_auth."user" SELECT id, id::text || '@student.nibm.lk', true FROM equista.profiles;
    UPDATE equista.settings SET rewards_enabled = true;`)
  await rows("INSERT INTO equista.categories(id,slug,name) VALUES ($1,'bags','Bags')", [category])
  await rows("INSERT INTO equista.zones(id,slug,name) VALUES ($1,'lab','Lab')", [zone])
  await rows("INSERT INTO equista.desk_locations(id,name,retired_at) VALUES ($1,'Shelf A',NULL),($2,'Old shelf',now()),($3,'Shelf B',NULL)", [shelf, oldShelf, otherShelf])

  const report = async (actor = finder) => {
    const id = randomUUID()
    assert.equal(await value(`SELECT result FROM equista.save_report_with_matching_consent($1,$2,NULL,'Found','Bag',
      'Canvas bag','',$3,$4,now() - interval '1 day','keep',NULL,NULL,false,NULL)`, [actor, id, category, zone]), "saved")
    return id
  }
  const claim = async (actor, found) => {
    const id = randomUUID()
    assert.equal(await value(`SELECT equista.submit_claim($1,$2,$3,NULL,NULL,NULL,
      decode(repeat('aa',17),'hex'),substring(uuid_send($2::uuid) for 12),1)`, [actor, id, found]), "saved")
    return id
  }
  const decide = (actor, id, decision = "approve") => value(
    `SELECT equista.decide_claim($1,$2,$3,'Verified',1,NULL,false,${deskTestKeySql})`, [actor, id, decision])
  const receive = (actor, id, place = shelf) => value("SELECT equista.receive_desk_item($1,$2,$3)", [actor, id, place])
  const handover = (actor, id) => value(
    `SELECT equista.record_handover($1,$2,$3,'Completed',now(),NULL,${deskTestPinSql("$2")},${deskTestKeySql})`,
    [actor, id, randomUUID()])
  const messages = (actor, id) => rows(
    "SELECT kind, href FROM equista.notifications WHERE recipient_id=$1 AND strpos(dedupe_key,$2) > 0 AND kind <> 'claim_submitted' ORDER BY created_at",
    [actor, id])
  const history = (id) => rows("SELECT event, actor_id, location_name FROM equista.desk_custody_events WHERE report_id=$1 ORDER BY id", [id])

  await t.test("approval asks the finder to bring the item, and receiving it tells the owner once", async () => {
    const found = await report()
    const id = await claim(owner, found)
    assert.equal(await decide(staff, id), "saved")
    assert.deepEqual(await messages(owner, id), [{ kind: "claim_approved_wait", href: "/workspace/claims/" + id }])
    assert.deepEqual(await messages(finder, id), [{ kind: "item_wanted", href: "/workspace/reports/" + found }])

    for (const actor of [finder, owner, admin]) assert.equal(await receive(actor, found), "unavailable")
    assert.equal(await receive(staff, found, oldShelf), "desk_location")
    assert.equal(await receive(staff, found, null), "desk_location")
    assert.deepEqual(await history(found), [])

    assert.equal(await receive(staff, found), "saved")
    assert.equal(await receive(staff, found), "saved")
    assert.equal(await receive(colleague, found), "saved")
    for (const place of [otherShelf, oldShelf, null]) assert.equal(await receive(colleague, found, place), "conflict")
    assert.equal(await value("SELECT location_id FROM equista.desk_items WHERE report_id=$1", [found]), shelf)
    assert.deepEqual(await history(found), [{ event: "received", actor_id: staff, location_name: "Shelf A" }])
    assert.deepEqual((await messages(owner, id)).map(({ kind }) => kind), ["claim_approved_wait", "item_ready"])
    assert.equal(await value("SELECT count(*)::int FROM equista.audit_events WHERE action='desk_item_received' AND subject_id=$1 AND actor_id=$2", [found, staff]), 1)

    // The report still belongs to the finder, who earns the points, but cannot close it now.
    assert.equal(await value("SELECT equista.is_desk_report($1)", [found]), false)
    assert.equal(await value("SELECT equista.transition_report($1,$2,1,'Closed')", [finder, found]), "desk_custody")
    assert.equal(await handover(colleague, id), "saved")
    assert.deepEqual((await history(found)).map(({ event }) => event), ["received", "released"])
    assert.equal(await value("SELECT count(*)::int FROM equista.reward_ledger WHERE recipient_id=$1", [finder]), 1)
    assert.equal(await receive(staff, found), "conflict")
  })

  await t.test("nobody receives an item they found or claim, and a finder's own rules stay", async () => {
    const own = await report(staff)
    assert.equal(await receive(staff, own), "unavailable")
    assert.equal(await receive(colleague, own), "saved")
    const claimed = await claim(owner, own)
    assert.equal(await value("SELECT equista.claim_review_conflict($1,$2)", [staff, claimed]), true)
    assert.equal(await value("SELECT equista.claim_entry_eligible($1,$2,NULL,NULL)", [staff, own]), false)

    const found = await report()
    const mine = await claim(staff, found)
    assert.equal(await receive(staff, found), "unavailable")
    assert.equal(await value("SELECT equista.withdraw_claim($1,$2)", [staff, mine]), "saved")
    assert.equal(await receive(staff, found), "saved")
  })

  await t.test("an item that is already at the desk is ready as soon as the claim is approved", async () => {
    const found = await report()
    assert.equal(await receive(staff, found), "saved")
    const id = await claim(owner, found)
    assert.equal(await decide(staff, id), "saved")
    assert.deepEqual((await messages(owner, id)).map(({ kind }) => kind), ["claim_approved"])
    assert.deepEqual(await messages(finder, id), [])
  })

  await t.test("the receiver does not record the disposal, and a handover works without receiving", async () => {
    const found = await report()
    assert.equal(await receive(staff, found), "saved")
    await rows("UPDATE equista.desk_items SET received_at = now() - interval '91 days' WHERE report_id=$1", [found])
    const dispose = (actor) => value("SELECT equista.record_desk_event($1,$2,'donated',NULL,'Charity')", [actor, found])
    assert.equal(await dispose(staff), "independent_staff")
    assert.equal(await dispose(colleague), "saved")

    const direct = await report()
    const id = await claim(owner, direct)
    assert.equal(await decide(staff, id), "saved")
    assert.equal(await handover(staff, id), "saved")
    assert.deepEqual(await history(direct), [])
  })

  await t.test("a move makes the first place a conflict", async () => {
    const found = await report()
    assert.equal(await receive(staff, found), "saved")
    assert.equal(await value("SELECT equista.record_desk_event($1,$2,'moved',$3,NULL)", [staff, found, otherShelf]), "saved")
    assert.equal(await receive(staff, found), "conflict")
    assert.equal(await receive(staff, found, otherShelf), "saved")
  })

  await t.test("retention leaves items at the desk to the disposal period", async () => {
    const [held, loose] = [await report(), await report()]
    assert.equal(await receive(staff, held), "saved")
    const age = (days) => db.exec(`ALTER TABLE equista.report_revisions DISABLE TRIGGER USER;
      UPDATE equista.report_revisions SET created_at = now() - interval '${days} days';
      ALTER TABLE equista.report_revisions ENABLE TRIGGER USER;`)
    await age(55)
    const reminded = () => rows("SELECT href FROM equista.notifications WHERE kind='report_retention_reminder' AND href IN ($1,$2)",
      ["/workspace/reports/" + held, "/workspace/reports/" + loose])
    assert.ok(await value("SELECT equista.send_retention_reminders(100)") >= 1)
    assert.deepEqual(await reminded(), [{ href: "/workspace/reports/" + loose }])

    await age(400)
    assert.ok(await value("SELECT equista.close_stale_reports(100)") >= 1)
    const status = (id) => value("SELECT status FROM equista.reports WHERE id=$1", [id])
    assert.equal(await status(loose), "Closed")
    assert.equal(await status(held), "Open")

    await rows("UPDATE equista.desk_items SET received_at = now() - interval '91 days' WHERE report_id=$1", [held])
    assert.equal(await value("SELECT equista.record_desk_event($1,$2,'disposed',NULL,'Broken')", [colleague, held]), "saved")
    assert.equal(await status(held), "Closed")
  })

  await t.test("a finder deletes their account while the desk holds the item, and the owner still gets it", async () => {
    const leaver = randomUUID()
    await rows("INSERT INTO equista.profiles (id,display_name,role) VALUES ($1,'Leaver','Reporter')", [leaver])
    await rows("INSERT INTO neon_auth.\"user\" VALUES ($1,'leaver@student.nibm.lk',true)", [leaver])
    const photo = async (id, key) => {
      await rows(`INSERT INTO equista.report_photos (report_id,revision,object_key,content_type,byte_size,matching_approval_model)
        VALUES ($1,1,$2,'image/webp',100,equista.matching_model_version())`, [id, key])
    }
    const [held, compared, home] = [await report(leaver), await report(leaver), await report(leaver)]
    for (const id of [held, compared, home]) await photo(id, "photos/" + id)
    await rows(`INSERT INTO equista.report_embeddings (report_id,revision,modality,model_version,embedding)
      VALUES ($1,1,'image',equista.matching_model_version(),array_fill(0.1::real, ARRAY[512])::public.vector)`, [compared])
    for (const id of [held, compared]) assert.equal(await receive(staff, id), "saved")
    const waiting = await claim(owner, held)
    assert.equal(await value("SELECT equista.delete_account($1)", [leaver]), "deleted")

    // The personal data goes as always. The listing at home is cancelled, the one at the desk is not.
    assert.deepEqual(await rows("SELECT display_name, deleted_at IS NOT NULL AS gone FROM equista.profiles WHERE id=$1", [leaver]),
      [{ display_name: "Deleted user", gone: true }])
    const state = (id) => rows("SELECT owner_id, status FROM equista.reports WHERE id=$1", [id])
    assert.deepEqual(await state(home), [{ owner_id: leaver, status: "Cancelled" }])
    assert.deepEqual(await state(held), [{ owner_id: leaver, status: "Open" }])
    assert.equal(await value("SELECT count(*)::int FROM equista.search_reports(NULL,NULL,NULL,NULL,$1,5,0)", [held]), 1)
    // No custodian inherits the finder's private text or photo.
    for (const id of [staff, colleague]) {
      const data = await value("SELECT equista.account_export($1)", [id])
      assert.ok(!data.reports.some((row) => row.id === held))
      assert.deepEqual(await rows("SELECT * FROM equista.report_photo_access($1,$2,1)", [id, compared]), [])
    }

    // An unprocessed photo is never sent for matching now. A finished comparison stays useful.
    const approved = (id) => value("SELECT equista.photo_matchable($1,1)", [id])
    assert.equal(await approved(held), false)
    assert.equal(await approved(compared), true)
    // A waiting claim keeps the photo, as before. The others go with the next batch.
    await value("SELECT equista.mark_photos_for_purge(100)")
    const purged = async () => (await rows("SELECT object_key FROM equista.purged_photos WHERE object_key = ANY($1)",
      [[held, compared, home].map((id) => "photos/" + id)])).map((row) => row.object_key).sort()
    assert.deepEqual(await purged(), ["photos/" + compared, "photos/" + home].sort())

    // Both custodians may still decide, and a new claim is possible.
    for (const id of [staff, colleague]) assert.equal(await value("SELECT equista.claim_review_conflict($1,$2)", [id, waiting]), false)
    assert.equal(await value("SELECT equista.claim_entry_eligible($1,$2,NULL,NULL)", [finder, compared]), true)
    const second = await claim(finder, held)
    assert.equal(await decide(colleague, second, "reject"), "saved")
    assert.equal(await decide(colleague, waiting), "saved")
    assert.equal(await handover(staff, waiting), "saved")
    assert.deepEqual(await state(held), [{ owner_id: leaver, status: "Closed" }])
    assert.deepEqual((await history(held)).map(({ event }) => event), ["received", "released"])

    // Nobody earns points for it, and nothing new is written to the deleted account.
    assert.equal(await value(`SELECT count(*)::int FROM equista.reward_ledger l JOIN equista.handovers h ON h.id = l.handover_id
      WHERE h.found_report_id=$1`, [held]), 0)
    assert.equal(await value("SELECT count(*)::int FROM equista.notifications WHERE recipient_id=$1", [leaver]), 0)
    await value("SELECT equista.mark_photos_for_purge(100)")
    assert.equal((await purged()).length, 3)
  })

  await t.test("an approved claim still has to be finished before the finder can delete their account", async () => {
    const found = await report()
    assert.equal(await receive(staff, found), "saved")
    const id = await claim(owner, found)
    assert.equal(await decide(staff, id), "saved")
    assert.equal(await value("SELECT equista.delete_account($1)", [finder]), "active_claim")
    assert.equal(await value("SELECT equista.is_desk_report($1)", [found]), false)
  })
})
