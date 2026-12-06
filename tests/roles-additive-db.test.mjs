import assert from "node:assert/strict"
import { randomUUID } from "node:crypto"
import { readdir, readFile } from "node:fs/promises"
import test from "node:test"
import { PGlite } from "@electric-sql/pglite"
import { vector } from "@electric-sql/pglite-pgvector"
import { deskTestKeySql, deskTestPinSql } from "./desk-fixtures.mjs"

const migrations = new URL("../db/migrations/", import.meta.url)

test("staff personal access and independent review", async (t) => {
  const db = await PGlite.create({ extensions: { vector } })
  t.after(() => db.close())
  const rows = async (sql, params = []) => (await db.query(sql, params)).rows
  const value = async (sql, params) =>
    Object.values((await rows(sql, params))[0])[0]

  await db.exec(`
    CREATE SCHEMA neon_auth;
    CREATE TABLE neon_auth."user" (id uuid PRIMARY KEY, email text, "emailVerified" boolean);
  `)
  for (const file of (await readdir(migrations)).sort()) {
    await db.exec(await readFile(new URL(file, migrations), "utf8"))
  }
  async function actor(role) {
    const id = randomUUID()
    await rows(
      "INSERT INTO equista.profiles (id, display_name, role) VALUES ($1,$2,$2::text::equista.account_role)",
      [id, role]
    )
    await rows('INSERT INTO neon_auth."user" VALUES ($1,$2,true)', [
      id,
      id + "@student.nibm.lk",
    ])
    return id
  }
  const custodian = await actor("Custodian")
  const finder = await actor("Custodian")
  const reviewer = await actor("Custodian")
  const admin = await actor("Administrator")
  const category = await value(
    "INSERT INTO equista.categories (slug,name) VALUES ('bottle','Bottle') RETURNING id"
  )
  const zone = await value(
    "INSERT INTO equista.zones (slug,name) VALUES ('lab','Lab') RETURNING id"
  )

  async function report(owner, kind) {
    const id = randomUUID()
    assert.equal(
      await value(
        `SELECT result FROM equista.save_report_with_matching_consent(
          $1,$2,NULL,$3,'Blue bottle','Metal bottle','Private markings',
          $4,$5,now(),'keep',NULL,NULL,false,NULL)`,
        [owner, id, kind, category, zone]
      ),
      "saved"
    )
    return id
  }
  async function submit(owner, found, lost, candidate = null) {
    const id = randomUUID()
    assert.equal(
      await value(
        `SELECT equista.submit_claim($1,$2,$3,$4,$5,$6,decode(repeat('aa',17),'hex'),
          substring(uuid_send($2::uuid) for 12),1)`,
        [owner, id, found, lost, candidate ? lost : null, candidate]
      ),
      "saved"
    )
    return id
  }
  const evidence = (owner, claim) =>
    value("SELECT count(*)::int FROM equista.read_claim_evidence($1,$2)", [
      owner,
      claim,
    ])
  const decide = (owner, claim, decision, lostRevision = 1) =>
    value(`SELECT equista.decide_claim($1,$2,$3,'Checked',1,$4,false,${deskTestKeySql})`, [
      owner,
      claim,
      decision,
      lostRevision,
    ])
  const handover = (owner, claim, id = randomUUID(), outcome = "Completed") =>
    value(`SELECT equista.record_handover($1,$2,$3,$4,now(),'Checked',${deskTestPinSql("$2")},${deskTestKeySql})`, [
      owner,
      claim,
      id,
      outcome,
    ])

  await t.test(
    "both staff roles can report, match, claim and use the personal workspace",
    async () => {
      for (const [owner, foundOwner] of [
        [custodian, admin],
        [admin, custodian],
      ]) {
        assert.equal(
          await value(
            "SELECT equista.save_campus_watch($1,$2,NULL,NULL,NULL)",
            [owner, category]
          ),
          true
        )
        const lost = await report(owner, "Lost")
        const found = await report(foundOwner, "Found")
        assert.equal(
          await value(
            "SELECT count(*)::int FROM equista.watch_suggestions($1) WHERE id=$2",
            [owner, found]
          ),
          1
        )
        assert.equal(
          await value("SELECT equista.dismiss_watch_suggestion($1,$2)", [
            owner,
            found,
          ]),
          true
        )
        const candidate = randomUUID()
        await rows(
          `
        INSERT INTO equista.match_candidates
          (id,lost_id,lost_revision,found_id,found_revision,clip_version,ranker_version,score,evidence_score,factors)
        VALUES ($1,$2,1,$3,1,equista.matching_clip_version(),'combined-v2',0.99,0.99,'{}')`,
          [candidate, lost, found]
        )
        const alert = await value(
          "INSERT INTO equista.match_alerts (candidate_id,recipient_id) VALUES ($1,$2) RETURNING id",
          [candidate, owner]
        )
        assert.equal(
          await value(
            "SELECT listing_id FROM equista.report_suggestions($1,$2,$3)",
            [owner, lost, candidate]
          ),
          found
        )
        assert.deepEqual(
          await rows("SELECT * FROM equista.report_suggestions($1,$2,$3)", [
            foundOwner,
            lost,
            candidate,
          ]),
          []
        )
        assert.equal(
          await value(
            "SELECT source FROM equista.inbox_entries WHERE recipient_id=$1 AND id=$2",
            [owner, alert]
          ),
          "match"
        )
        await rows("SELECT equista.mark_all_inbox_read($1)", [owner])
        assert.equal(
          await value(
            "SELECT read_at IS NOT NULL FROM equista.inbox_entries WHERE recipient_id=$1 AND id=$2",
            [owner, alert]
          ),
          true
        )
        const claim = await submit(owner, found, lost, candidate)
        assert.equal(await evidence(owner, claim), 1)
        assert.equal(await evidence(reviewer, claim), 1)
        if (owner !== admin) assert.equal(await evidence(admin, claim), 0)
        assert.equal(await decide(admin, claim, "approve"), "unavailable")
        assert.equal(await handover(admin, claim), "unavailable")
        const exported = await value("SELECT equista.account_export($1)", [
          owner,
        ])
        assert.equal(exported.profile.id, owner)
        assert.equal(
          await value("SELECT equista.withdraw_claim($1,$2)", [owner, claim]),
          "saved"
        )
        assert.equal(
          await value("SELECT equista.transition_report($1,$2,1,'Closed')", [
            owner,
            lost,
          ]),
          "saved"
        )
      }
    }
  )

  await t.test(
    "only independent custodians receive review alerts and act on a claim",
    async () => {
      await db.exec("UPDATE equista.reward_policy SET enabled=true")
      const lost = await report(custodian, "Lost")
      const found = await report(finder, "Found")
      const claim = await submit(custodian, found, lost)
      assert.deepEqual(
        await rows(
          "SELECT recipient_id FROM equista.notifications WHERE href=$1",
          ["/workspace/review/" + claim]
        ),
        [{ recipient_id: reviewer }]
      )
      assert.deepEqual(
        await rows(
          "SELECT recipient_id FROM equista.notifications WHERE href=$1 AND kind='claim_submitted'",
          ["/workspace/reports/" + found]
        ),
        [{ recipient_id: finder }]
      )

      for (const party of [custodian, finder]) {
        assert.equal(await decide(party, claim, "approve"), "unavailable")
        assert.equal(await decide(party, claim, "reject"), "unavailable")
      }
      const rejected = await submit(
        custodian,
        await report(finder, "Found"),
        lost
      )
      assert.equal(await decide(reviewer, rejected, "reject"), "saved")
      assert.equal(await decide(reviewer, claim, "approve"), "saved")
      for (const party of [custodian, finder]) {
        assert.equal(await decide(party, claim, "revoke"), "unavailable")
        assert.equal(await handover(party, claim), "unavailable")
        assert.equal(
          await handover(party, claim, randomUUID(), "Incomplete"),
          "unavailable"
        )
      }
      assert.equal(
        await value(
          "SELECT count(*)::int FROM equista.handovers WHERE claim_id=$1",
          [claim]
        ),
        0
      )
      assert.equal(await decide(reviewer, claim, "revoke"), "saved")

      const next = await submit(custodian, found, lost)
      assert.equal(await decide(reviewer, next, "approve"), "saved")
      const attempt = randomUUID()
      assert.equal(await handover(reviewer, next, attempt), "saved")
      assert.equal(
        await value(
          "SELECT points FROM equista.reward_ledger WHERE handover_id=$1",
          [attempt]
        ),
        10
      )
      assert.equal(
        await value("SELECT equista.review_reward($1,$2,'dispute')", [
          finder,
          attempt,
        ]),
        "unavailable"
      )
      assert.equal(
        await value("SELECT equista.send_return_thanks($1,$2,'grateful')", [
          custodian,
          next,
        ]),
        true
      )
      assert.equal(
        await value("SELECT preset FROM equista.received_return_thanks($1)", [
          finder,
        ]),
        "grateful"
      )
      assert.equal(
        await value(
          "SELECT preset FROM equista.inbox_entries WHERE recipient_id=$1 AND id=$2",
          [finder, attempt]
        ),
        "grateful"
      )
      assert.equal(
        await value("SELECT equista.set_reward_participation($1,true)", [
          admin,
        ]),
        true
      )
    }
  )

  await t.test(
    "a report owner cannot hide or restore their own report",
    async () => {
      const found = await report(custodian, "Found")
      const moderate = (owner, hidden, revision) =>
        value("SELECT equista.moderate_report($1,$2,$3,'Checked',$4)", [
          owner,
          found,
          hidden,
          revision,
        ])
      assert.equal(await moderate(custodian, true, 1), "unavailable")
      assert.equal(await moderate(admin, true, 1), "unavailable")
      assert.equal(await moderate(reviewer, true, 1), "saved")
      assert.equal(await moderate(custodian, false, 2), "unavailable")
      assert.equal(await moderate(reviewer, false, 2), "saved")
    }
  )

  await t.test(
    "the reward trigger independently rejects a finder-recorded handover",
    async () => {
      const found = await report(finder, "Found")
      const claim = await submit(admin, found, null)
      assert.equal(await decide(reviewer, claim, "approve", null), "saved")
      const attempt = randomUUID()
      assert.equal(await handover(finder, claim, attempt), "unavailable")

      // Insert as the fixture owner to exercise the reward trigger independently
      // of the workflow function, as with a pre-0015 handover.
      await rows(
        `
      INSERT INTO equista.handovers (id,claim_id,found_report_id,custodian_id,outcome,occurred_at)
      VALUES ($1,$2,$3,$4,'Completed',now())`,
        [attempt, claim, found, finder]
      )
      assert.equal(
        await value("SELECT status FROM equista.claims WHERE id=$1", [claim]),
        "Handed over"
      )
      assert.equal(
        await value(
          "SELECT count(*)::int FROM equista.reward_ledger WHERE handover_id=$1",
          [attempt]
        ),
        0
      )
    }
  )
})
