import assert from "node:assert/strict"
import { randomUUID } from "node:crypto"
import test from "node:test"
import { directPool, transaction } from "../db/admin.mjs"

async function withWaveThree(work) {
  const pool = directPool()
  try {
    return await transaction(
      pool,
      async (db) => {
        const { rows } = await db.query(
          "SELECT to_regprocedure('equista.search_listings(text,equista.report_kind,uuid,uuid,uuid,integer,integer)') IS NOT NULL AS installed"
        )
        if (!rows[0].installed) {
          throw new Error(
            "Run the Wave 3 migrations on a development database before SQL tests."
          )
        }
        return work(db)
      },
      { rollback: true }
    )
  } finally {
    await pool.end()
  }
}

test(
  "report writes and safe search enforce ownership, revisions and availability",
  {
    skip: !process.env.DATABASE_URL_UNPOOLED
      ? "Set DATABASE_URL_UNPOOLED for database checks"
      : process.env.NEON_BRANCH === "production" &&
        "Use a Neon development branch for database checks",
  },
  () =>
    withWaveThree(async (db) => {
      const owner = randomUUID()
      const other = randomUUID()
      const category = randomUUID()
      const zone = randomUUID()
      const id = randomUUID()
      const cancelled = randomUUID()
      const hidden = randomUUID()
      const lockLost = randomUUID()
      const lockFound = randomUUID()
      const claim = randomUUID()
      const key = "reports/" + id + "/private.webp"

      await db.query(
        "INSERT INTO equista.profiles (id, display_name) VALUES ($1, 'Owner'), ($2, 'Other')",
        [owner, other]
      )
      await db.query(
        "INSERT INTO equista.categories (id, slug, name) VALUES ($1, $2, $2)",
        [category, "test-category-" + category]
      )
      await db.query(
        "INSERT INTO equista.zones (id, slug, name) VALUES ($1, $2, $2)",
        [zone, "test-zone-" + zone]
      )

      const save = async ({
        actor = owner,
        report = id,
        expected = null,
        kind = "Found",
        title = "Citrine satchel",
        summary = "Citrine canvas bag",
        photo = "keep",
        objectKey = null,
      } = {}) =>
        (
          await db.query(
            "SELECT * FROM equista.save_report($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)",
            [
              actor,
              report,
              expected,
              kind,
              title,
              summary,
              "privacycanary",
              category,
              zone,
              "2026-11-01T02:30Z",
              photo,
              objectKey,
              objectKey ? 37 : null,
            ]
          )
        ).rows[0]
      const transition = async (actor, reportId, revision, status) =>
        (
          await db.query(
            "SELECT equista.transition_report($1,$2,$3,$4) AS result",
            [actor, reportId, revision, status]
          )
        ).rows[0].result
      const listings = async (q, listingId = null) =>
        (
          await db.query(
            "SELECT * FROM equista.search_listings($1,'Found',$2,$3,$4,24,0)",
            [q, category, zone, listingId]
          )
        ).rows

      assert.deepEqual(await save({ photo: "replace", objectKey: key }), {
        result: "saved",
        saved_revision: 1,
        photo_used: true,
      })
      assert.deepEqual(
        await save({ photo: "replace", objectKey: key + "-retry" }),
        {
          result: "already_saved",
          saved_revision: 1,
          photo_used: false,
        }
      )
      assert.equal(
        (await save({ actor: other, expected: 1 })).result,
        "unavailable"
      )
      assert.equal(await transition(other, id, 1, "Closed"), "unavailable")
      const readPhoto = async (actor, revision) =>
        (
          await db.query("SELECT * FROM equista.owned_report_photo($1,$2,$3)", [
            actor,
            id,
            revision,
          ])
        ).rows
      assert.deepEqual(await readPhoto(owner, 1), [
        { object_key: key, content_type: "image/webp" },
      ])
      assert.deepEqual(await readPhoto(other, 1), [])
      assert.equal((await save({ expected: 1, kind: "Lost" })).result, "kind")
      assert.equal((await save({ expected: 1 })).saved_revision, 1)
      assert.equal(
        (await save({ expected: 1, title: "Citrine tote bag" })).saved_revision,
        2
      )
      const photos = (
        await db.query(
          "SELECT object_key FROM equista.report_photos WHERE report_id = $1 ORDER BY revision",
          [id]
        )
      ).rows
      assert.deepEqual(
        photos.map((row) => row.object_key),
        [key, key]
      )
      assert.deepEqual(await readPhoto(owner, 1), [])
      assert.deepEqual(await readPhoto(owner, 2), [
        { object_key: key, content_type: "image/webp" },
      ])
      assert.equal(
        (await save({ expected: 1, title: "Stale tab" })).result,
        "stale"
      )
      assert.equal(
        (
          await save({
            expected: 2,
            title: "Citrine tote bag",
            photo: "remove",
          })
        ).saved_revision,
        3
      )
      assert.equal(
        (
          await db.query(
            "SELECT 1 FROM equista.report_photos WHERE report_id = $1 AND revision = 3",
            [id]
          )
        ).rowCount,
        0
      )
      const safeRows = await listings("citrine")
      assert.equal(safeRows[0].id, id)
      assert.equal(safeRows[0].title, "Citrine tote bag")
      assert.deepEqual(Object.keys(safeRows[0]).sort(), [
        "category_id",
        "category_name",
        "event_date",
        "id",
        "kind",
        "safe_summary",
        "title",
        "zone_id",
        "zone_name",
      ])
      assert.deepEqual(await listings("privacycanary"), [])
      assert.equal(
        (
          await db.query(
            "SELECT 1 FROM equista.search_listings('citrine','Lost',$1,$2,NULL,24,0)",
            [category, zone]
          )
        ).rowCount,
        0
      )
      assert.equal(
        (
          await db.query(
            "SELECT 1 FROM equista.search_listings('citrine','Found',$1,$2,NULL,24,0)",
            [randomUUID(), zone]
          )
        ).rowCount,
        0
      )
      assert.equal(
        (
          await db.query(
            "SELECT 1 FROM equista.search_listings('citrine','Found',$1,$2,NULL,24,0)",
            [category, randomUUID()]
          )
        ).rowCount,
        0
      )

      assert.equal((await save({ report: cancelled })).result, "saved")
      assert.equal((await save({ report: hidden })).result, "saved")
      assert.equal(
        (await save({ report: lockLost, kind: "Lost", title: "Locked lost" }))
          .result,
        "saved"
      )
      assert.equal(
        (
          await save({
            report: lockFound,
            title: "Locked found",
            summary: "Claim fixture",
          })
        ).result,
        "saved"
      )
      await db.query(
        "INSERT INTO equista.claims (id, found_report_id, lost_report_id, claimant_id) VALUES ($1, $2, $3, $4)",
        [claim, lockFound, lockLost, owner]
      )
      await db.query(
        "UPDATE equista.claims SET status = 'Approved', decision_reason = 'Test claim approval' WHERE id = $1",
        [claim]
      )
      assert.equal(
        (await save({ report: lockFound, expected: 1, title: "Blocked edit" }))
          .result,
        "locked"
      )
      assert.equal(await transition(owner, lockLost, 1, "Closed"), "locked")
      assert.equal(await transition(owner, cancelled, 1, "Cancelled"), "saved")
      await db.query(
        "UPDATE equista.reports SET hidden = true, moderation_reason = 'Test' WHERE id = $1",
        [hidden]
      )
      assert.equal(await transition(owner, id, 3, "Closed"), "saved")
      assert.equal(await transition(owner, id, 3, "Closed"), "saved")
      assert.equal(await transition(owner, id, 3, "Cancelled"), "locked")
      assert.equal(
        (await save({ expected: 3, title: "Another change" })).result,
        "locked"
      )
      for (const listingId of [id, cancelled, hidden])
        assert.deepEqual(await listings("", listingId), [])
      assert.deepEqual(await listings("citrine"), [])
      assert.equal(
        (
          await db.query(
            "SELECT count(*)::int AS count FROM equista.audit_events WHERE subject_id = $1 AND action = 'report_revised' AND actor_id = $2",
            [id, owner]
          )
        ).rows[0].count,
        2
      )
    })
)
