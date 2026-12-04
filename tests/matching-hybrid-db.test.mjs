import assert from "node:assert/strict"
import { randomUUID } from "node:crypto"
import { readFile, readdir } from "node:fs/promises"
import test from "node:test"
import { PGlite } from "@electric-sql/pglite"
import { vector } from "@electric-sql/pglite-pgvector"
import { JINA_EMBEDDING_VERSION } from "../lib/matching/model.ts"
import { actor, openIsolatedDatabase } from "../evaluation/wave7-db.mjs"

const migrations = new URL("../db/migrations/", import.meta.url)
const migration = "0011_hybrid_matching.sql"
const v1 = "jina-embeddings-v5-omni-nano:text-matching:512:v1"
const unit = JSON.stringify([1, ...Array(511).fill(0)])
const opposite = JSON.stringify([-1, ...Array(511).fill(0)])
const start = "2026-11-01T12:00:00Z"
const later = "2026-11-01T22:00:00Z"
const earlier = "2026-11-01T02:00:00Z"
const attributes = {
  item: "wallet",
  colors: ["black", "brown"],
  materials: ["leather"],
  shape: null,
}

async function setupCorpus(db) {
  const [bags, other, near, adjacent, far] = Array.from(
    { length: 5 },
    randomUUID
  )
  await db.query(
    "INSERT INTO equista.categories(id,slug,name) VALUES ($1,'bags','Bags'),($2,'other','Other')",
    [bags, other]
  )
  await db.query(
    "INSERT INTO equista.zones(id,slug,name) VALUES ($1,'near','Near'),($2,'adjacent','Adjacent'),($3,'far','Far')",
    [near, adjacent, far]
  )
  async function seed({
    kind,
    version = JINA_EMBEDDING_VERSION,
    category = bags,
    zone = near,
    at = start,
    summary = "Wallet black leather",
    text = unit,
    photo = false,
    payload = attributes,
    owner = actor,
  }) {
    const id = randomUUID()
    await db.query(
      `SELECT * FROM equista.save_report_with_matching_consent(
        $1,$2,NULL,$3,'Wallet',$4,'Private detail',$5,$6,$7,$8,$9,$10,$11,$12
      )`,
      [
        owner,
        id,
        kind,
        summary,
        category,
        zone,
        at,
        photo ? "replace" : "remove",
        photo ? `reports/${id}/${id}.webp` : null,
        photo ? 8 : null,
        photo,
        version,
      ]
    )
    await db.query(
      `INSERT INTO equista.report_embeddings(report_id,revision,modality,model_version,embedding)
       VALUES ($1,1,'text',$2,$3)`,
      [id, version, text]
    )
    if (photo) {
      await db.query(
        `INSERT INTO equista.report_embeddings(report_id,revision,modality,model_version,embedding)
         VALUES ($1,1,'image',$2,$3)`,
        [id, version, unit]
      )
    }
    await db.query(
      "UPDATE equista.matching_jobs SET state='complete', attributes=$2 WHERE report_id=$1",
      [id, JSON.stringify(payload)]
    )
    return id
  }
  const pairs = async (source) =>
    (
      await db.query(
        "SELECT peer_id, score::float8, evidence_score::float8, factors FROM equista.score_matching_pairs($1)",
        [source]
      )
    ).rows
  return { bags, other, near, adjacent, far, seed, pairs }
}

test("hybrid factors use stemmed overlap, directional chronology, symmetric adjacency, and available attributes", async () => {
  const db = await openIsolatedDatabase()
  try {
    const { other, near, adjacent, far, seed, pairs } = await setupCorpus(db)
    const zones = [near, adjacent].sort()
    await db.query("INSERT INTO equista.zone_adjacency VALUES ($1,$2)", zones)
    await assert.rejects(
      db.query("INSERT INTO equista.zone_adjacency VALUES ($2,$1)", zones),
      { code: "23514" }
    )
    const lost = await seed({ kind: "Lost" })
    const afterward = await seed({
      kind: "Found",
      zone: adjacent,
      at: later,
      summary: "Black leather wallets cracked",
      payload: { ...attributes, colors: ["black", "white"] },
    })
    const before = await seed({
      kind: "Found",
      zone: adjacent,
      at: earlier,
      summary: "Black leather wallets cracked",
      payload: { ...attributes, colors: ["black", "white"] },
    })
    const crossStrong = await seed({
      kind: "Found",
      category: other,
      zone: far,
      text: opposite,
      payload: null,
    })
    const crossWeak = await seed({
      kind: "Found",
      category: other,
      text: opposite,
      payload: null,
      summary: "Green fabric pouch",
    })
    const rows = await pairs(lost)
    const get = (id) => rows.find(({ peer_id }) => peer_id === id)
    const forward = get(afterward)
    assert.equal(forward.factors.lexical.value, 0.75)
    assert.equal(forward.factors.item.value, 1)
    assert.equal(forward.factors.color.value, 1 / 3)
    assert.equal(forward.factors.material.value, 1)
    assert.equal(forward.factors.shape, undefined)
    assert.equal(forward.factors.location.value, 0.5)
    assert.equal(forward.factors.time.found_after, true)
    assert.ok(forward.factors.time.value > 0)
    assert.equal(get(before).factors.time.value, 0)
    assert.ok(forward.score > get(before).score)
    const reverse = (await pairs(afterward)).find(
      ({ peer_id }) => peer_id === lost
    )
    assert.deepEqual(reverse.factors, forward.factors)
    assert.ok(
      Math.abs(
        Object.values(forward.factors).reduce(
          (sum, factor) => sum + factor.weight,
          0
        ) - 1
      ) < 1e-12
    )
    assert.equal(get(crossStrong).factors.category.value, 0.85)
    assert.equal(get(crossStrong).factors.location.value, 0)
    assert.equal(get(crossStrong).factors.item, undefined)
    assert.ok(get(crossStrong).evidence_score < 0.85)
    assert.equal(get(crossWeak), undefined)
    const {
      rows: [boundary],
    } = await db.query(
      `SELECT equista.match_time_score($1,$1::timestamptz-interval '6 hours')::float8 AS tolerated,
        equista.match_time_score($1,$1::timestamptz-interval '6 hours 1 second')::float8 AS penalized,
        equista.match_time_score($1,$1::timestamptz+interval '168 hours')::float8 AS expired`,
      [start]
    )
    assert.ok(boundary.tolerated > 0)
    assert.equal(boundary.penalized, 0)
    assert.equal(boundary.expired, 0)
  } finally {
    await db.close()
  }
})

test("v2 invalidates old text and leases, preserves image consent, and refreshes existing alerts in place", async () => {
  const db = await PGlite.create({ extensions: { vector } })
  const finder = randomUUID()
  const query = async (sql, parameters = []) =>
    (await db.query(sql, parameters)).rows
  const apply = async (file) =>
    db.exec(await readFile(new URL(file, migrations), "utf8"))
  try {
    for (const file of (await readdir(migrations))
      .filter((file) => file < migration)
      .sort())
      await apply(file)
    await query(
      "INSERT INTO equista.profiles(id,display_name) VALUES ($1,'Owner'),($2,'Finder')",
      [actor, finder]
    )
    const { seed } = await setupCorpus(db)
    const lost = await seed({ kind: "Lost", version: v1, photo: true })
    const found = await seed({
      kind: "Found",
      version: v1,
      photo: true,
      owner: finder,
    })
    const pending = await seed({ kind: "Found", version: v1, photo: false })
    const [lease] = await query(
      `UPDATE equista.matching_jobs SET state='processing', lease_until=now()+interval '2 minutes'
       WHERE report_id=$1 RETURNING id, attempt_token`,
      [pending]
    )
    await query("SELECT equista.publish_matching_candidates($1,1)", [lost])
    const [v1Candidate] = await query(
      "SELECT id FROM equista.active_match_candidates"
    )
    const [notice] = await query(
      "UPDATE equista.match_alerts SET read_at=now() WHERE recipient_id=$1 RETURNING id,read_at",
      [actor]
    )
    await apply(migration)
    assert.deepEqual(
      await query("SELECT equista.matching_clip_version() AS version"),
      [{ version: JINA_EMBEDDING_VERSION }]
    )
    assert.notEqual(JINA_EMBEDDING_VERSION, v1)
    assert.deepEqual(
      await query("SELECT id FROM equista.active_match_candidates"),
      []
    )
    assert.deepEqual(
      await query(
        "SELECT state,lease_until FROM equista.matching_jobs WHERE id=$1",
        [lease.id]
      ),
      [{ state: "superseded", lease_until: null }]
    )
    assert.deepEqual(
      await query(
        "SELECT equista.checkpoint_matching_job($1,$2,'text',$3) AS saved",
        [lease.id, lease.attempt_token, unit]
      ),
      [{ saved: false }]
    )
    assert.deepEqual(
      await query(
        "SELECT modality FROM equista.report_embeddings WHERE report_id=$1 AND model_version=$2",
        [lost, JINA_EMBEDDING_VERSION]
      ),
      [{ modality: "image" }]
    )

    for (const id of [lost, found]) {
      const [job] = await query(
        "SELECT id,attempt_token FROM equista.matching_jobs WHERE report_id=$1 AND clip_version=$2",
        [id, JINA_EMBEDDING_VERSION]
      )
      const args = [job.id, job.attempt_token]
      const [claim] = await query(
        "SELECT * FROM equista.claim_matching_job($1,$2)",
        args
      )
      assert.equal(claim.text_cached, false)
      assert.equal(claim.image_cached, true)
      assert.equal(claim.attributes_cached, true)
      assert.ok(claim.photo_key)
      await query("SELECT equista.checkpoint_matching_job($1,$2,'text',$3)", [
        ...args,
        unit,
      ])
      assert.deepEqual(
        await query(
          "SELECT equista.finish_matching_job($1,$2,NULL,false) AS finished",
          args
        ),
        [{ finished: true }]
      )
    }
    assert.deepEqual(
      await query(
        "SELECT id, ranker_version FROM equista.active_match_candidates"
      ),
      [{ id: v1Candidate.id, ranker_version: "combined-v2" }]
    )
    assert.deepEqual(
      await query(
        "SELECT id,read_at FROM equista.active_match_alerts WHERE recipient_id=$1",
        [actor]
      ),
      [notice]
    )
    assert.deepEqual(
      await query("SELECT count(*)::int AS count FROM equista.match_alerts"),
      [{ count: 2 }]
    )
  } finally {
    await db.close()
  }
})
