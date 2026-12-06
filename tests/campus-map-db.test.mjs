import assert from "node:assert/strict"
import { randomUUID } from "node:crypto"
import { readFile, readdir } from "node:fs/promises"
import { after, before, test } from "node:test"
import { PGlite } from "@electric-sql/pglite"
import { vector } from "@electric-sql/pglite-pgvector"

import { JINA_EMBEDDING_VERSION } from "../lib/matching/model.ts"

const directory = new URL("../db/migrations/", import.meta.url)
let db
const [admin, reporter, zoneA, zoneB, category] = Array.from(
  { length: 5 },
  randomUUID
)

before(async () => {
  db = await PGlite.create({ extensions: { vector } })
  for (const file of (await readdir(directory))
    .filter((name) => /^\d{4}_.+\.sql$/.test(name))
    .sort()) {
    if (file > "0018_reporting_ux.sql") break
    await db.exec(await readFile(new URL(file, directory), "utf8"))
  }
  await db.query(
    "INSERT INTO equista.profiles(id,display_name,role) VALUES ($1,'Admin','Administrator'),($2,'Reporter','Reporter')",
    [admin, reporter]
  )
  await db.query(
    "INSERT INTO equista.zones(id,slug,name) VALUES ($1,'a','Zone A'),($2,'b','Zone B')",
    [zoneA, zoneB]
  )
  await db.query(
    "INSERT INTO equista.categories(id,slug,name) VALUES ($1,'bottles','Bottles')",
    [category]
  )
})

after(async () => db?.close())

async function result(query, params) {
  return (await db.query(query, params)).rows[0].result
}

const neighbour = "SELECT equista.set_zone_neighbour($1,$2,$3,$4) AS result"
const shape = "SELECT equista.set_zone_map_shape($1,$2,$3) AS result"

test("non-admins cannot update map assignments or adjacency", async () => {
  assert.equal(
    await result(neighbour, [reporter, zoneA, zoneB, true]),
    "unavailable"
  )
  assert.equal(await result(shape, [reporter, zoneA, "library"]), "unavailable")
  assert.deepEqual(
    (await db.query("SELECT * FROM equista.zone_adjacency")).rows,
    []
  )
})

test("one audited adjacency pair is visible from either zone and scores 0.5 in both directions", async () => {
  async function createReport(kind, zone) {
    const id = randomUUID()
    const [saved] = (
      await db.query(
        `SELECT * FROM equista.save_report_with_matching_consent(
        $1,$2,NULL,$3,'Blue water bottle','Blue plastic bottle','',$4,$5,
        '2026-11-01T12:00:00Z','remove',NULL,NULL,false,$6
      )`,
        [reporter, id, kind, category, zone, JINA_EMBEDDING_VERSION]
      )
    ).rows
    assert.equal(saved.result, "saved")
    await db.query(
      `INSERT INTO equista.report_embeddings(report_id, revision, modality, model_version, embedding)
       VALUES ($1, 1, 'text', $2, $3)`,
      [id, JINA_EMBEDDING_VERSION, JSON.stringify([1, ...Array(511).fill(0)])]
    )
    await db.query(
      "UPDATE equista.matching_jobs SET state='complete' WHERE report_id=$1",
      [id]
    )
    return id
  }
  const lost = await createReport("Lost", zoneA)
  const found = await createReport("Found", zoneB)
  async function location(source, peer) {
    return result(
      "SELECT (factors->'location'->>'value')::float8 AS result FROM equista.score_matching_pairs($1) WHERE peer_id=$2",
      [source, peer]
    )
  }
  assert.equal(await location(lost, found), 0)
  assert.equal(await result(neighbour, [admin, zoneB, zoneA, true]), "saved")
  assert.equal(await result(neighbour, [admin, zoneA, zoneB, true]), "saved")
  const [first, second] = [zoneA, zoneB].sort()
  assert.deepEqual(
    (await db.query("SELECT * FROM equista.zone_adjacency")).rows,
    [{ zone_a: first, zone_b: second }]
  )
  assert.equal(await location(lost, found), 0.5)
  assert.equal(await location(found, lost), 0.5)
  assert.deepEqual(
    (
      await db.query(
        "SELECT actor_id, subject_id, outcome FROM equista.audit_events WHERE action='zone_adjacency_changed'"
      )
    ).rows,
    [
      {
        actor_id: admin,
        subject_id: zoneB,
        outcome: { neighbour_id: zoneA, adjacent: true },
      },
    ]
  )
  assert.equal(await result(neighbour, [admin, zoneA, zoneB, false]), "saved")
  assert.equal(await location(found, lost), 0)
})

test("retiring a zone preserves its assignment and frees the shape for another active zone", async () => {
  assert.equal(await result(shape, [admin, zoneA, "alley"]), "invalid")
  assert.equal(await result(shape, [admin, zoneA, "library"]), "saved")
  assert.equal(await result(shape, [admin, zoneB, "library"]), "duplicate")
  assert.equal(
    await result(
      "SELECT equista.manage_taxonomy($1,'zones',$2,'retire',NULL) AS result",
      [admin, zoneA]
    ),
    "saved"
  )
  assert.equal(await result(shape, [admin, zoneB, "library"]), "saved")
  assert.equal(await result(shape, [admin, zoneA, null]), "unavailable")
  assert.equal(
    (
      await db.query("SELECT map_shape_id FROM equista.zones WHERE id=$1", [
        zoneA,
      ])
    ).rows[0].map_shape_id,
    "library"
  )
})

test("autofill counts suggested and terminal outcomes without report or actor data", async () => {
  await db.exec(`INSERT INTO equista.report_autofill_outcomes (id, outcome) VALUES
    (gen_random_uuid(), NULL), (gen_random_uuid(), 'accepted-unchanged'),
    (gen_random_uuid(), 'edited'), (gen_random_uuid(), 'rejected')`)
  const [counts] = (
    await db.query(`SELECT suggested::int, accepted_unchanged::int,
    edited::int, rejected::int FROM equista.report_autofill_counts`)
  ).rows
  assert.deepEqual(counts, {
    suggested: 4,
    accepted_unchanged: 1,
    edited: 1,
    rejected: 1,
  })
})
