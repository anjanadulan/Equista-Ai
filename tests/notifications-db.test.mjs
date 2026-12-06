import assert from "node:assert/strict"
import { randomUUID } from "node:crypto"
import { readdir, readFile } from "node:fs/promises"
import test from "node:test"
import { PGlite } from "@electric-sql/pglite"
import { vector } from "@electric-sql/pglite-pgvector"
import { deskTestKeySql, deskTestPinSql } from "./desk-fixtures.mjs"

const migrations = new URL("../db/migrations/", import.meta.url)

test("notification workflows, private inbox and delivery leases", async (t) => {
  const db = await PGlite.create({ extensions: { vector } })
  t.after(() => db.close())
  const rows = async (sql, args = []) => (await db.query(sql, args)).rows
  const value = async (sql, args) => (await rows(sql, args))[0]?.result

  await db.exec(`
    CREATE SCHEMA neon_auth;
    CREATE TABLE neon_auth."user" (id uuid PRIMARY KEY, email text, "emailVerified" boolean);
  `)
  for (const name of (await readdir(migrations)).sort()) {
    await db.exec(await readFile(new URL(name, migrations), "utf8"))
  }

  const [claimant, finder, other, reviewer, reviewer2, admin, category, zone] =
    Array.from({ length: 8 }, randomUUID)
  await rows(
    `
    INSERT INTO equista.profiles (id, display_name, role) VALUES
      ($1,'Private Claimant','Reporter'), ($2,'Private Finder','Reporter'), ($3,'Other','Reporter'),
      ($4,'Private Reviewer','Custodian'), ($5,'Reviewer Two','Custodian'), ($6,'Admin','Administrator')
  `,
    [claimant, finder, other, reviewer, reviewer2, admin]
  )
  await rows(
    "INSERT INTO equista.categories (id,slug,name) VALUES ($1,'bags','Bags')",
    [category]
  )
  await rows(
    "INSERT INTO equista.zones (id,slug,name) VALUES ($1,'lab','Lab')",
    [zone]
  )

  async function makeReport(owner, kind) {
    const id = randomUUID()
    assert.equal(
      await value(
        `
      SELECT result FROM equista.save_report_with_matching_consent(
        $1,$2,NULL,$3,'Bag','Canvas bag','Private Report Detail',
        $4,$5,now() - interval '1 day','keep',NULL,NULL,false,NULL)
    `,
        [owner, id, kind, category, zone]
      ),
      "saved"
    )
    return id
  }
  const found = () => makeReport(finder, "Found")

  const submit = (id, report) =>
    value(
      `
    SELECT equista.submit_claim($1,$2,$3,NULL,NULL,NULL,decode(repeat('aa',17),'hex'),
      substring(uuid_send($2::uuid) for 12),1) AS result
  `,
      [claimant, id, report]
    )
  const decide = (id, decision) =>
    value(
      `
    SELECT equista.decide_claim($1,$2,$3,'Private Decision Evidence claimant@student.nibm.lk',
      1,NULL,false,${deskTestKeySql}) AS result
  `,
      [reviewer, id, decision]
    )
  const moderate = (report, hidden, revision) =>
    value(
      `
    SELECT equista.moderate_report($1,$2,$3,'Private Moderation Reason',$4) AS result
  `,
      [reviewer, report, hidden, revision]
    )
  const handover = (id, attempt, outcome) =>
    value(
      `
    SELECT equista.record_handover($1,$2,$3,$4,now(),'Private Handover Note',
      ${deskTestPinSql("$2")},${deskTestKeySql}) AS result
  `,
      [reviewer, id, attempt, outcome]
    )
  const inbox = (actor) =>
    rows(
      `
    SELECT source,id,kind,title,body,href,read_at FROM equista.inbox_entries WHERE recipient_id=$1
  `,
      [actor]
    )
  const kinds = async (actor) =>
    (await inbox(actor)).map(({ kind }) => kind).sort()

  const report = await found()
  const claim = randomUUID()

  await t.test(
    "submission reaches the owner and each Custodian once",
    async () => {
      assert.equal(await submit(claim, report), "saved")
      assert.equal(await submit(claim, report), "saved")
      for (const actor of [finder, reviewer, reviewer2]) {
        assert.deepEqual(await kinds(actor), ["claim_submitted"])
      }
      assert.deepEqual(await kinds(admin), [])
      assert.deepEqual(await kinds(claimant), [])
    }
  )

  await t.test(
    "approval and each handover attempt reach the right recipients",
    async () => {
      assert.equal(await decide(claim, "approve"), "saved")
      assert.equal(await decide(claim, "approve"), "conflict")
      for (const attempt of [randomUUID(), randomUUID()]) {
        assert.equal(await handover(claim, attempt, "Incomplete"), "saved")
        assert.equal(await handover(claim, attempt, "Incomplete"), "saved")
      }
      assert.deepEqual(await kinds(finder), ["claim_submitted"])
      const complete = randomUUID()
      assert.equal(await handover(claim, complete, "Completed"), "saved")
      assert.equal(await handover(claim, complete, "Completed"), "saved")
      assert.equal(await handover(claim, randomUUID(), "Completed"), "saved")
      assert.deepEqual(await kinds(claimant), [
        "claim_approved",
        "handover_completed",
        "handover_incomplete",
        "handover_incomplete",
      ])
      assert.deepEqual(await kinds(finder), [
        "claim_submitted",
        "handover_completed",
      ])
    }
  )

  await t.test(
    "rejection, revocation and withdrawal each produce one notification",
    async () => {
      const secondReport = await found()
      for (const [decision, kind] of [
        ["reject", "claim_rejected"],
        ["revoke", "claim_revoked"],
      ]) {
        const id = randomUUID()
        assert.equal(await submit(id, secondReport), "saved")
        if (decision === "revoke")
          assert.equal(await decide(id, "approve"), "saved")
        assert.equal(await decide(id, decision), "saved")
        assert.equal(await decide(id, decision), "conflict")
        assert.equal(
          (await kinds(claimant)).filter((item) => item === kind).length,
          1
        )
      }
      const id = randomUUID()
      assert.equal(await submit(id, secondReport), "saved")
      for (let replay = 0; replay < 2; replay++) {
        assert.equal(
          await value("SELECT equista.withdraw_claim($1,$2) AS result", [
            claimant,
            id,
          ]),
          "saved"
        )
      }
      assert.equal(
        (await kinds(claimant)).filter((kind) => kind === "claim_withdrawn")
          .length,
        1
      )
    }
  )

  await t.test(
    "visibility cycles notify once per change and texts stay generic",
    async () => {
      for (const [hidden, revision] of [
        [true, 1],
        [false, 2],
        [true, 3],
        [false, 4],
      ]) {
        assert.equal(await moderate(report, hidden, revision), "saved")
        assert.equal(await moderate(report, hidden, revision + 1), "saved")
      }
      const ownerKinds = await kinds(finder)
      assert.equal(
        ownerKinds.filter((kind) => kind === "report_hidden").length,
        2
      )
      assert.equal(
        ownerKinds.filter((kind) => kind === "report_restored").length,
        2
      )
      const content = JSON.stringify(
        await rows("SELECT title, body FROM equista.notifications")
      )
      assert.doesNotMatch(
        content,
        /Private|claimant@student\.nibm\.lk|aaaaaaaa/
      )
    }
  )

  await t.test(
    "recipient-scoped reads and marks include private thank-yous",
    async () => {
      assert.equal(
        await value(
          "SELECT equista.send_return_thanks($1,$2,'grateful') AS result",
          [claimant, claim]
        ),
        true
      )
      const finderEntries = await inbox(finder)
      const thanks = finderEntries.find(({ kind }) => kind === "return_thanks")
      const notification = finderEntries.find(
        ({ kind }) => kind === "handover_completed"
      )
      assert.ok(thanks)
      assert.ok(notification)
      assert.deepEqual(await inbox(other), [])
      for (const { id, source } of [thanks, notification]) {
        assert.deepEqual(
          await rows("SELECT * FROM equista.mark_inbox_read($1,$2,$3)", [
            other,
            source,
            id,
          ]),
          []
        )
        assert.equal(
          (
            await rows("SELECT * FROM equista.mark_inbox_read($1,$2,$3)", [
              finder,
              source,
              id,
            ])
          ).length,
          1
        )
      }
      await rows("SELECT equista.mark_all_inbox_read($1)", [other])
      assert.equal(
        (await inbox(finder)).filter(({ read_at }) => !read_at).length,
        finderEntries.length - 2
      )
      await rows("SELECT equista.mark_all_inbox_read($1)", [finder])
      assert.ok((await inbox(finder)).every(({ read_at }) => read_at))
      assert.ok((await inbox(claimant)).every(({ read_at }) => !read_at))
    }
  )

  await t.test(
    "matches share chronological pagination and bulk read with other items",
    async () => {
      const lostId = await makeReport(other, "Lost")
      const foundId = await found()
      const candidate = randomUUID()
      const alert = randomUUID()
      await rows(
        `
      INSERT INTO equista.match_candidates
        (id,lost_id,lost_revision,found_id,found_revision,clip_version,ranker_version,score,evidence_score,factors)
      VALUES ($1,$2,1,$3,1,equista.matching_clip_version(),'combined-v2',0.99,0.99,'{}')
    `,
        [candidate, lostId, foundId]
      )
      await rows(
        `
      INSERT INTO equista.match_alerts (id,candidate_id,recipient_id,created_at)
      VALUES ($1,$2,$3,now() + interval '1 minute')
    `,
        [alert, candidate, finder]
      )
      const page = await rows(
        `
      SELECT source,id,href FROM equista.inbox_entries WHERE recipient_id=$1
      ORDER BY created_at DESC,source,id DESC LIMIT 1
    `,
        [finder]
      )
      assert.deepEqual(page, [
        {
          source: "match",
          id: alert,
          href: "/workspace/reports/" + foundId + "/matches/" + candidate,
        },
      ])
      assert.deepEqual(
        await rows("SELECT * FROM equista.read_match_alert($1,$2)", [
          other,
          alert,
        ]),
        []
      )
      await rows("SELECT equista.mark_all_inbox_read($1)", [finder])
      assert.ok((await inbox(finder)).find(({ id }) => id === alert).read_at)
      assert.equal(await moderate(foundId, true, 1), "saved")
      assert.ok(!(await inbox(finder)).some(({ id }) => id === alert))
    }
  )

  await t.test(
    "creation replays preserve one outbox row and workers cannot double-lease it",
    async () => {
      const key = "retention:test:" + report
      const create = (title) =>
        value(
          `
      SELECT equista.create_notification($1,'retention_reminder',$2,'Generic message',
        '/workspace/reports',$3) AS result
    `,
          [finder, title, key]
        )
      const id = await create("Report reminder")
      assert.equal(await create("Changed retry text"), id)
      assert.deepEqual(
        await rows(
          `
      SELECT n.title, o.attempt_count FROM equista.notifications n
      JOIN equista.notification_outbox o ON o.notification_id = n.id WHERE n.id = $1
    `,
          [id]
        ),
        [{ title: "Report reminder", attempt_count: 0 }]
      )
      await rows(
        "UPDATE equista.notification_outbox SET next_attempt_at = now() + interval '1 day' WHERE notification_id <> $1",
        [id]
      )
      const lease = () =>
        rows("SELECT * FROM equista.lease_notification_emails()")
      const [first] = await lease()
      assert.equal(first.notification_id, id)
      assert.deepEqual(await lease(), [])
      assert.equal(
        await value(
          "SELECT equista.finish_notification_email($1,$2,'retry') AS result",
          [id, first.lease_token]
        ),
        true
      )
      assert.deepEqual(await lease(), [])
      await rows(
        "UPDATE equista.notification_outbox SET next_attempt_at = now() WHERE notification_id=$1",
        [id]
      )
      const [retry] = await lease()
      assert.notEqual(retry.lease_token, first.lease_token)
      assert.equal(
        await value(
          "SELECT equista.finish_notification_email($1,$2,'sent') AS result",
          [id, first.lease_token]
        ),
        false
      )
      assert.equal(
        await value(
          "SELECT equista.finish_notification_email($1,$2,'sent') AS result",
          [id, retry.lease_token]
        ),
        true
      )
      assert.equal(await create("Report reminder"), id)
      assert.deepEqual(await lease(), [])
    }
  )
})
