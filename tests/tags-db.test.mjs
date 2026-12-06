import assert from "node:assert/strict"
import { randomUUID } from "node:crypto"
import { readdir, readFile } from "node:fs/promises"
import test from "node:test"
import { PGlite } from "@electric-sql/pglite"
import { vector } from "@electric-sql/pglite-pgvector"
import { deriveTagCode, hashTagCode } from "../lib/tags/code.ts"

test("tag workflows and custodian evidence", async (t) => {
  const db = await PGlite.create({ extensions: { vector } })
  t.after(() => db.close())
  const migrations = new URL("../db/migrations/", import.meta.url)
  const rows = async (sql, args = []) => (await db.query(sql, args)).rows
  await db.exec(`
    CREATE SCHEMA neon_auth;
    CREATE TABLE neon_auth."user" (id uuid PRIMARY KEY, email text, "emailVerified" boolean);
  `)
  for (const name of (await readdir(migrations)).sort()) {
    await db.exec(await readFile(new URL(name, migrations), "utf8"))
  }

  const [owner, finder, other, reviewer, category, zone, tag, replacement] =
    Array.from({ length: 8 }, randomUUID)
  await rows(`INSERT INTO equista.profiles (id, display_name, role) VALUES
    ($1,'Owner','Reporter'), ($2,'Finder','Reporter'), ($3,'Other','Reporter'),
    ($4,'Reviewer','Custodian')`, [owner, finder, other, reviewer])
  await rows("INSERT INTO equista.categories (id,slug,name) VALUES ($1,'bags','Bags')", [category])
  await rows("INSERT INTO equista.zones (id,slug,name) VALUES ($1,'lab','Lab')", [zone])
  const codeHash = hashTagCode(deriveTagCode(tag, Buffer.alloc(32, 123)))
  const newHash = hashTagCode(deriveTagCode(replacement, Buffer.alloc(32, 123)))
  const register = async (actor, id, hash, previous = null) => (
    await rows(`SELECT equista.register_item_tag($1,$2,$3,'Blue bag',$4,'Private note',$5)
      AS result`, [actor, id, hash, category, previous])
  )[0].result
  const submit = async (actor, hash = codeHash, targetZone = zone) => (
    await rows(`SELECT * FROM equista.report_item_tag_found(
      $1,$2,$3,now() - interval '5 minutes','desk','With staff')
    `, [actor, hash, targetZone])
  )[0]
  const scan = async (actor, hash = codeHash) => (
    await rows("SELECT * FROM equista.scan_item_tag($1,$2)", [actor, hash])
  )[0]
  const signal = async (actor, claim) => (
    await rows("SELECT equista.claimant_owns_item_tag($1,$2) AS signal", [actor, claim])
  )[0].signal

  await t.test("registration and scan reveal only the label and category", async () => {
    assert.equal(await register(owner, tag, codeHash), "saved")
    assert.deepEqual(await scan(finder), { label: "Blue bag", category_name: "Bags" })
    assert.equal(await scan(null), undefined)
  })

  await t.test("owner cannot report the tag", async () => {
    assert.equal((await submit(owner)).result, "own_tag")
  })

  let foundId
  await t.test("bad location rolls back and repeated scans save one report and notification", async () => {
    assert.equal((await submit(finder, codeHash, randomUUID())).result, "zone")
    const first = await submit(finder)
    foundId = first.report_id
    assert.equal(first.result, "saved")
    assert.deepEqual(await submit(finder), { report_id: foundId, result: "duplicate" })
    assert.deepEqual(await submit(other), { report_id: null, result: "duplicate" })
    assert.deepEqual(await rows(`SELECT report.id, report.kind, report.owner_id,
      link.tag_id, revision.private_details
      FROM equista.reports report
      JOIN equista.item_tag_found_reports link ON link.report_id = report.id
      JOIN equista.report_revisions revision ON revision.report_id = report.id`), [{
      id: foundId, kind: "Found", owner_id: finder, tag_id: tag,
      private_details: "Left with the security desk.\n\nWith staff",
    }])
    assert.equal((await rows("SELECT report_id FROM equista.matching_jobs WHERE report_id = $1", [foundId])).length, 1)
    assert.equal((await rows(`SELECT id FROM equista.search_listings(
      '', 'Found', NULL, NULL, $1, 1, 0)`, [foundId])).length, 1)
    assert.deepEqual(await rows("SELECT recipient_id, kind, href FROM equista.notifications"), [{
      recipient_id: owner, kind: "tag_found", href: "/workspace/search/" + foundId,
    }])
  })

  await t.test("replacement preserves review history and deactivation rejects reports", async () => {
    assert.equal(await register(other, replacement, newHash, tag), "unavailable")
    assert.equal(await register(owner, replacement, newHash, tag), "saved")
    assert.equal(await scan(finder), undefined)
    assert.equal((await submit(finder)).result, "inactive")
    assert.deepEqual(await scan(finder, newHash), { label: "Blue bag", category_name: "Bags" })
    assert.equal((await rows("SELECT equista.deactivate_item_tag($1,$2) AS ok", [other, replacement]))[0].ok, false)
    assert.equal((await rows("SELECT equista.deactivate_item_tag($1,$2) AS ok", [owner, replacement]))[0].ok, true)
    assert.equal((await submit(finder, newHash)).result, "inactive")
  })

  await t.test("only custodians see tag ownership for the claimant, and claims stay pending", async () => {
    async function claim(actor) {
      const id = randomUUID()
      const [row] = await rows(`SELECT equista.submit_claim($1,$2,$3,NULL,NULL,NULL,
        decode(repeat('aa',17),'hex'), substring(uuid_send($2::uuid) for 12),1) AS result`,
      [actor, id, foundId])
      assert.equal(row.result, "saved")
      return id
    }
    const ownerClaim = await claim(owner)
    const otherClaim = await claim(other)
    assert.equal(await signal(reviewer, ownerClaim), true)
    assert.equal(await signal(reviewer, otherClaim), false)
    assert.equal(await signal(owner, ownerClaim), false)
    assert.deepEqual(await rows("SELECT status FROM equista.claims WHERE id = $1", [ownerClaim]),
      [{ status: "Pending" }])
  })

  await t.test("account deletion scrubs the tag label and private note", async () => {
    const account = randomUUID()
    const id = randomUUID()
    const hash = hashTagCode(deriveTagCode(id, Buffer.alloc(32, 123)))
    await rows("INSERT INTO equista.profiles (id, display_name) VALUES ($1, 'Member')", [account])
    assert.equal(await register(account, id, hash), "saved")
    assert.equal((await rows("SELECT equista.delete_account($1) AS result", [account]))[0].result, "deleted")
    assert.equal(await scan(finder, hash), undefined)
    assert.deepEqual(await rows(`SELECT label, private_note, deactivated_at IS NOT NULL AS inactive
      FROM equista.item_tags WHERE id = $1`, [id]), [
      { label: "Deleted tag", private_note: "", inactive: true },
    ])
  })
})
