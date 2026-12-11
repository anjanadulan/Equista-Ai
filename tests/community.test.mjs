import assert from "node:assert/strict"
import { randomUUID } from "node:crypto"
import { readdir, readFile } from "node:fs/promises"
import test from "node:test"
import { PGlite } from "@electric-sql/pglite"
import { vector } from "@electric-sql/pglite-pgvector"
import { deskTestKeySql, deskTestPinSql } from "./desk-fixtures.mjs"

test("private community messages and watches never bypass the claim or public listing boundary", async (t) => {
  const db = await PGlite.create({ extensions: { vector } })
  t.after(() => db.close())
  const query = async (sql, args = []) => (await db.query(sql, args)).rows
  const value = async (sql, args) => (await query(sql, args))[0].value
  const migrations = new URL("../db/migrations/", import.meta.url)
  await db.exec(
    'CREATE SCHEMA neon_auth; CREATE TABLE neon_auth."user" (id uuid PRIMARY KEY,email text,"emailVerified" boolean)'
  )
  for (const file of (await readdir(migrations)).sort())
    await db.exec(await readFile(new URL(file, migrations), "utf8"))
  const [owner, finder, other, staff, category, zone, found, claim] =
    Array.from({ length: 8 }, randomUUID)
  await query(
    "INSERT INTO equista.profiles(id,display_name,role) VALUES ($1,'Owner','Reporter'),($2,'Finder','Reporter'),($3,'Other','Reporter'),($4,'Staff','Custodian')",
    [owner, finder, other, staff]
  )
  await query(
    "INSERT INTO equista.categories(id,name,slug) VALUES($1,'Cases','cases')",
    [category]
  )
  await query(
    "INSERT INTO equista.zones(id,name,slug) VALUES($1,'Lab','lab')",
    [zone]
  )
  const report = (id, actor) =>
    value(
      "SELECT result AS value FROM equista.save_report_with_matching_consent($1,$2,NULL,'Found','Pencil case','Canvas case','Private identifying mark',$3,$4,now(),'keep',NULL,NULL,false,NULL)",
      [actor, id, category, zone]
    )
  const send = (actor, preset) =>
    value("SELECT equista.send_return_thanks($1,$2,$3) AS value", [
      actor,
      claim,
      preset,
    ])
  const inbox = (actor) =>
    query("SELECT * FROM equista.received_return_thanks($1)", [actor])
  const watch = (actor, c, z, from = null, to = null) =>
    value("SELECT equista.save_campus_watch($1,$2,$3,$4,$5) AS value", [
      actor,
      c,
      z,
      from,
      to,
    ])
  const alerts = (actor) =>
    query("SELECT * FROM equista.watch_suggestions($1)", [actor])
  const dismiss = (actor, id) =>
    value("SELECT equista.dismiss_watch_suggestion($1,$2) AS value", [
      actor,
      id,
    ])
  assert.equal(await report(found, finder), "saved")
  await t.test(
    "watch opt-in starts now; overlaps coalesce and only current public listings appear",
    async () => {
      assert.deepEqual(await alerts(other), [])
      assert.equal(await watch(randomUUID(), category, zone), false)
      assert.equal(await watch(staff, category, zone), true)
      assert.deepEqual(await alerts(staff), [])
      assert.equal(await watch(other, randomUUID(), zone), false)
      assert.equal(await watch(other, category, zone), true)
      assert.deepEqual(await alerts(other), [])
      const pending = randomUUID(),
        own = randomUUID()
      assert.equal(await report(pending, finder), "saved")
      assert.equal(await report(own, other), "saved")
      const rows = await alerts(other)
      assert.deepEqual(rows, [{ id: pending, title: "Pencil case" }])
      assert.deepEqual(await alerts(finder), [])
      assert.equal(await watch(other, category, zone), true)
      assert.deepEqual(await alerts(other), rows)
      assert.equal(await dismiss(finder, pending), false)
      assert.equal(await dismiss(other, own), false)
      await query("SELECT equista.moderate_report($1,$2,true,'Private',1)", [
        staff,
        pending,
      ])
      assert.deepEqual(await alerts(other), [])
      assert.equal(await dismiss(other, pending), false)
      await query("SELECT equista.moderate_report($1,$2,false,'Cleared',2)", [
        staff,
        pending,
      ])
      const hour = await value(
        "SELECT EXTRACT(HOUR FROM now() AT TIME ZONE 'Asia/Colombo')::int AS value",
        []
      )
      assert.equal(
        await watch(other, category, zone, hour, (hour + 1) % 24),
        true
      )
      assert.deepEqual(await alerts(other), [])
      assert.equal(await watch(other, category, zone), true)
      assert.deepEqual(await alerts(other), rows)
      assert.equal(await dismiss(other, pending), true)
      assert.deepEqual(await alerts(other), [])
      assert.equal(await watch(other, null, null), true)
      assert.deepEqual(await alerts(other), [])
    }
  )
  await t.test(
    "only the verified claimant may send one canned message, only to the finder",
    async () => {
      assert.equal(await send(owner, "grateful"), false)
      await query(
        "SELECT equista.submit_claim($1,$2,$3,NULL,NULL,NULL,decode(repeat('aa',17),'hex'),substring(uuid_send($2::uuid) for 12),1)",
        [owner, claim, found]
      )
      assert.equal(await send(owner, "grateful"), false)
      await query(
        `SELECT equista.decide_claim($1,$2,'approve','Verified',1,NULL,false,${deskTestKeySql})`,
        [staff, claim]
      )
      assert.equal(await send(owner, "grateful"), false)
      await query(
        "SELECT equista.record_handover($1,$2,$3,'Incomplete',now(),'Not yet')",
        [staff, claim, randomUUID()]
      )
      assert.equal(await send(owner, "grateful"), false)
      await query(
        `SELECT equista.record_handover($1,$2,$3,'Completed',now(),NULL,${deskTestPinSql("$2")},${deskTestKeySql})`,
        [staff, claim, randomUUID()]
      )
      for (const actor of [finder, other, staff])
        assert.equal(await send(actor, "grateful"), false)
      assert.equal(await send(owner, "a free-text message"), false)
      assert.equal(await send(owner, "grateful"), true)
      assert.equal(await send(owner, "grateful"), true)
      assert.equal(await send(owner, "made-day"), true)
      assert.deepEqual(await inbox(finder), [{ preset: "grateful" }])
      for (const actor of [owner, other, staff])
        assert.deepEqual(await inbox(actor), [])
      assert.equal(
        await value(
          "SELECT count(*)::int AS value FROM equista.return_thanks",
          []
        ),
        1
      )
    }
  )
})
