import assert from "node:assert/strict"
import { createCipheriv, randomBytes, randomUUID } from "node:crypto"
import test from "node:test"
import { directPool, transaction } from "../db/admin.mjs"

async function rejectsQuery(connection, sql, values, code) {
  await connection.query("SAVEPOINT expected_error")
  await assert.rejects(connection.query(sql, values), { code })
  await connection.query("ROLLBACK TO SAVEPOINT expected_error")
  await connection.query("RELEASE SAVEPOINT expected_error")
}

const model = "fixture/clip-vit-base-patch32:v1"
function unitVector(dimension = 512) {
  return JSON.stringify(
    Array.from({ length: dimension }, (_, index) => (index === 0 ? 1 : 0))
  )
}

test(
  "Wave 2 database preserves role, evidence, revision and handover invariants",
  {
    skip: !process.env.DATABASE_URL_UNPOOLED,
  },
  async () => {
    const pool = directPool()
    try {
      await transaction(
        pool,
        async (db) => {
          const claimant = randomUUID()
          const finder = randomUUID()
          const reviewer = randomUUID()
          const admin = randomUUID()
          const category = randomUUID()
          const zone = randomUUID()
          const lost = randomUUID()
          const found = randomUUID()
          const photoFound = randomUUID()
          const claim = randomUUID()
          const competingClaim = randomUUID()

          await db.query(
            `
        INSERT INTO equista.profiles (id, display_name)
        VALUES ($1, 'Test claimant'), ($2, 'Test finder'), ($3, 'Test reviewer'), ($4, 'Test admin')
      `,
            [claimant, finder, reviewer, admin]
          )
          const profile = await db.query(
            "SELECT role FROM equista.profiles WHERE id = $1",
            [claimant]
          )
          assert.equal(profile.rows[0].role, "Reporter")

          await db.query("SELECT set_config('equista.actor_id', $1, true)", [
            admin,
          ])
          await db.query(
            "UPDATE equista.profiles SET role = 'Custodian' WHERE id = $1",
            [reviewer]
          )
          await db.query(
            "UPDATE equista.profiles SET role = 'Administrator' WHERE id = $1",
            [admin]
          )

          await db.query(
            "INSERT INTO equista.categories (id, slug, name) VALUES ($1, $2, $3)",
            [category, category, "Test " + category]
          )
          await db.query(
            "INSERT INTO equista.zones (id, slug, name) VALUES ($1, $2, $3)",
            [zone, zone, "Test " + zone]
          )

          async function revise(id, revision) {
            await db.query(
              `
          INSERT INTO equista.report_revisions (report_id, revision, category_id, zone_id, event_at, title, safe_summary, private_details)
          VALUES ($1, $2, $3, $4, now(), 'A fixture item', 'Safe sample summary', 'Synthetic identifying detail')
        `,
              [id, revision, category, zone]
            )
          }

          async function insertReport(id, owner, kind) {
            await db.query("SELECT set_config('equista.actor_id', $1, true)", [
              owner,
            ])
            await db.query(
              "INSERT INTO equista.reports (id, owner_id, kind) VALUES ($1, $2, $3)",
              [id, owner, kind]
            )
            await revise(id, 1)
          }

          await insertReport(lost, claimant, "Lost")
          await insertReport(found, finder, "Found")
          await insertReport(photoFound, finder, "Found")
          await db.query("SET CONSTRAINTS ALL IMMEDIATE")
          const insertVector = `
        INSERT INTO equista.report_embeddings (report_id, revision, modality, model_version, embedding)
        VALUES ($1, $2, $3, $4, $5::vector)
      `
          await rejectsQuery(
            db,
            insertVector,
            [lost, 1, "text", model, unitVector(3)],
            "22000"
          )
          await rejectsQuery(
            db,
            insertVector,
            [lost, 1, "image", model, unitVector()],
            "23503"
          )
          await rejectsQuery(
            db,
            insertVector,
            [lost, 3, "text", model, unitVector()],
            "23503"
          )
          await db.query(insertVector, [lost, 1, "text", model, unitVector()])
          await rejectsQuery(
            db,
            insertVector,
            [lost, 1, "text", model, unitVector()],
            "23505"
          )
          await db.query(insertVector, [found, 1, "text", model, unitVector()])
          await db.query(insertVector, [
            photoFound,
            1,
            "text",
            model,
            unitVector(),
          ])
          await db.query(
            `
        INSERT INTO equista.report_photos (report_id, revision, object_key, content_type, byte_size)
        VALUES ($1, 1, $2, 'image/webp', 100)
      `,
            [photoFound, "fixtures/" + photoFound]
          )
          await db.query(insertVector, [
            photoFound,
            1,
            "image",
            model,
            unitVector(),
          ])

          // Scoring reads only completed jobs on the current model, so mark each revision complete.
          const completeJobs = () =>
            db.query(
              "UPDATE equista.matching_jobs SET state = 'complete' WHERE report_id = ANY($1::uuid[])",
              [[lost, found, photoFound]]
            )
          const rank = async () =>
            (
              await db.query(
                "SELECT peer_id AS report_id, peer_revision AS revision FROM equista.score_matching_pairs($1, false) ORDER BY peer_id",
                [lost]
              )
            ).rows
          await completeJobs()
          assert.deepEqual(
            (await rank()).map(({ report_id }) => report_id),
            [found, photoFound].sort()
          )
          await db.query(
            "UPDATE equista.reports SET hidden = true, moderation_reason = 'Synthetic moderation' WHERE id = $1",
            [photoFound]
          )
          await revise(found, 2)
          await db.query(
            "UPDATE equista.reports SET current_revision = 2 WHERE id = $1",
            [found]
          )
          await completeJobs()
          assert.deepEqual(await rank(), [])
          await db.query(insertVector, [found, 2, "text", model, unitVector()])
          assert.deepEqual(await rank(), [{ report_id: found, revision: 2 }])

          await db.query("SELECT set_config('equista.actor_id', $1, true)", [
            claimant,
          ])
          await db.query(
            `
        INSERT INTO equista.claims (id, found_report_id, lost_report_id, claimant_id) VALUES
          ($1, $3, $4, $5), ($2, $3, NULL, $6)
      `,
            [claim, competingClaim, found, lost, claimant, finder]
          )

          const nonce = randomBytes(12)
          const cipher = createCipheriv("aes-256-gcm", randomBytes(32), nonce)
          const ciphertext = Buffer.concat([
            cipher.update("Synthetic evidence"),
            cipher.final(),
            cipher.getAuthTag(),
          ])
          await db.query(
            "INSERT INTO equista.claim_evidence VALUES ($1, $2, $3, 1)",
            [claim, ciphertext, nonce]
          )
          for (const [actor, expected] of [
            [claimant, 1],
            [reviewer, 1],
            [finder, 0],
            [admin, 0],
          ]) {
            const evidence = await db.query(
              "SELECT * FROM equista.read_claim_evidence($1, $2)",
              [actor, claim]
            )
            assert.equal(evidence.rowCount, expected)
            if (expected)
              assert.deepEqual(evidence.rows[0].ciphertext, ciphertext)
          }

          await db.query("SELECT set_config('equista.actor_id', $1, true)", [
            reviewer,
          ])
          const approve =
            "UPDATE equista.claims SET status = 'Approved', decision_reason = 'Synthetic evidence', linked_lost_verified = $2 WHERE id = $1"
          await db.query(approve, [claim, true])
          await rejectsQuery(db, approve, [competingClaim, false], "23505")
          await rejectsQuery(
            db,
            "UPDATE equista.reports SET status = 'Cancelled' WHERE id = $1",
            [found],
            "23514"
          )
          await revise(found, 3)
          await rejectsQuery(
            db,
            "UPDATE equista.reports SET current_revision = 3 WHERE id = $1",
            [found],
            "23514"
          )

          const handover = `
        INSERT INTO equista.handovers (claim_id, found_report_id, custodian_id, outcome, occurred_at, note)
        VALUES ($1, $2, $3, $4, now(), $5)
      `
          await rejectsQuery(
            db,
            handover,
            [claim, found, admin, "Completed", null],
            "23514"
          )
          await db.query(handover, [
            claim,
            found,
            reviewer,
            "Incomplete",
            "Sample retry",
          ])
          assert.equal(
            (
              await db.query(
                "SELECT status FROM equista.claims WHERE id = $1",
                [claim]
              )
            ).rows[0].status,
            "Approved"
          )
          await db.query(handover, [claim, found, reviewer, "Completed", null])
          await rejectsQuery(
            db,
            handover,
            [claim, found, reviewer, "Completed", null],
            "23505"
          )

          const claimStates = (
            await db.query(
              "SELECT status FROM equista.claims WHERE id IN ($1, $2)",
              [claim, competingClaim]
            )
          ).rows
          assert.deepEqual(claimStates.map(({ status }) => status).sort(), [
            "Handed over",
            "Rejected",
          ])
          const reports = await db.query(
            "SELECT status FROM equista.reports WHERE id IN ($1, $2)",
            [lost, found]
          )
          assert.equal(reports.rows.length, 2)
          assert.ok(reports.rows.every(({ status }) => status === "Closed"))

          const audit = (
            await db.query(
              "SELECT action, actor_id, outcome FROM equista.audit_events WHERE subject_id IN ($1, $2, $3, $4)",
              [claim, found, photoFound, reviewer]
            )
          ).rows
          assert.ok(
            audit.some(
              ({ action, actor_id }) =>
                action === "role_changed" && actor_id === admin
            )
          )
          assert.ok(audit.some(({ action }) => action === "report_revised"))
          assert.ok(
            audit.some(({ action }) => action === "report_visibility_changed")
          )
          assert.ok(
            audit.some(
              ({ action, actor_id }) =>
                action === "claim_status_changed" && actor_id === reviewer
            )
          )
          assert.ok(!JSON.stringify(audit).includes("Synthetic evidence"))
          await rejectsQuery(
            db,
            "DELETE FROM equista.audit_events WHERE subject_id = $1",
            [claim],
            "23514"
          )
        },
        { rollback: true }
      )
    } finally {
      await pool.end()
    }
  }
)
