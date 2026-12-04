import assert from "node:assert/strict"
import { performance } from "node:perf_hooks"
import { cpus, platform, arch } from "node:os"
import { pathToFileURL } from "node:url"
import { actor, openIsolatedDatabase } from "./wave7-db.mjs"

export function percentile(values, fraction) {
  assert.ok(values.length > 0 && fraction > 0 && fraction <= 1)
  return [...values].sort((a, b) => a - b)[
    Math.ceil(values.length * fraction) - 1
  ]
}

const query = `SELECT peer_id, score, evidence_score, factors
  FROM equista.score_matching_pairs($1,true)
  WHERE evidence_score >= equista.combined_match_cutoff()
  ORDER BY score DESC, peer_id`

async function seedTo(db, last, count) {
  await db.transaction(async (tx) => {
    await tx.query(
      "CREATE TEMP TABLE batch ON COMMIT DROP AS SELECT * FROM bench_rows WHERE n>$1 AND n<=$2",
      [last, count]
    )
    await tx.query(
      `INSERT INTO equista.reports(id,owner_id,kind)
      SELECT id,$1, CASE WHEN n%2=1 THEN 'Lost' ELSE 'Found' END::equista.report_kind FROM batch`,
      [actor]
    )
    await tx.exec(`
      INSERT INTO equista.report_revisions(report_id,revision,category_id,zone_id,event_at,title,safe_summary,private_details)
        SELECT id,1,category,zone,timestamptz '2026-11-01 00:00:00Z'+(n*11%336)*interval '1 hour',
        'Synthetic item','Generated benchmark report','' FROM batch;
      INSERT INTO equista.report_photos(report_id,revision,object_key,content_type,byte_size,matching_approved,matching_approval_model)
        SELECT id,1,'reports/'||id||'/synthetic.webp','image/webp',512,true,equista.matching_clip_version() FROM batch;
      INSERT INTO equista.report_embeddings(report_id,revision,modality,model_version,embedding)
        SELECT b.id,1,v.modality,equista.matching_clip_version(),v.embedding FROM batch b JOIN bench_vectors v ON v.slot=b.n%31;
      UPDATE equista.matching_jobs AS j SET state='complete',
        attributes='{"item":"bag","colors":["black"],"materials":["nylon"],"shape":null}'::jsonb
        FROM batch WHERE j.report_id=batch.id
    `)
  })
  // Include normal planner stats; data generation/statistics are never timed.
  await db.exec("ANALYZE")
}

export async function runLatency({
  sizes = [100, 1000, 5000],
  runs = 30,
  warmups = 6,
} = {}) {
  assert.ok(
    sizes.length &&
      sizes.every(
        (n, i) =>
          Number.isInteger(n) &&
          n >= 24 &&
          n <= 5000 &&
          (!i || sizes[i - 1] < n)
      )
  )
  assert.ok(
    Number.isInteger(runs) &&
      runs >= 1 &&
      Number.isInteger(warmups) &&
      warmups >= 1
  )
  const db = await openIsolatedDatabase()
  try {
    await db.exec(`INSERT INTO equista.categories(slug,name) SELECT 'bench-category-'||g,'Benchmark category '||g FROM generate_series(0,2) g;
      INSERT INTO equista.zones(slug,name) SELECT 'bench-zone-'||g,'Benchmark zone '||g FROM generate_series(0,3) g;
      INSERT INTO equista.zone_adjacency(zone_a, zone_b)
        SELECT least(a.id, b.id), greatest(a.id, b.id) FROM equista.zones a JOIN equista.zones b
          ON (a.slug, b.slug) IN (('bench-zone-0', 'bench-zone-1'), ('bench-zone-2', 'bench-zone-3'));
      CREATE TEMP TABLE bench_vectors AS SELECT s AS slot,m::equista.embedding_modality AS modality,
        array(SELECT ((d * (s+7) + d*d + 17*CASE WHEN m='text' THEN 1 ELSE 7 END)%101)::real/100 - 0.5
          FROM generate_series(1,512) d ORDER BY d)::vector(512) AS embedding
        FROM generate_series(0,30) s CROSS JOIN unnest(ARRAY['text','image']) m`)
    await db.query(
      `CREATE TEMP TABLE bench_rows AS SELECT n,md5('wave7:'||n)::uuid AS id,c.id AS category,z.id AS zone
      FROM generate_series(1,$1::int) n
      JOIN equista.categories c ON c.slug='bench-category-'||(n%3)
      JOIN equista.zones z ON z.slug='bench-zone-'||(n%4)`,
      [sizes.at(-1)]
    )
    const observations = []
    let last = 0
    for (const size of sizes) {
      await seedTo(db, last, size)
      last = size
      const { rows } = await db.query(
        `SELECT b.id, (SELECT count(*)::int FROM bench_rows p
        WHERE p.n<=$1 AND p.n%2=0) AS peers
        FROM bench_rows b WHERE b.n%2=1 AND b.n<=24 ORDER BY b.n`,
        [size]
      )
      const times = [],
        suggestions = []
      // First query after seeding, not a physical I/O cold-start measurement.
      let firstAfterSeedMs = 0
      for (let i = 0; i < 1 + warmups + runs; ++i) {
        const source = rows[i % rows.length]
        const start = performance.now()
        const result = await db.query(query, [source.id])
        const ms = performance.now() - start
        if (i === 0) firstAfterSeedMs = ms
        else if (i > warmups) {
          times.push(ms)
          suggestions.push(result.rows.length)
        }
      }
      const round = (n) => Math.round(n * 100) / 100
      observations.push({
        reports: size,
        oppositeKind: [
          Math.min(...rows.map((r) => r.peers)),
          Math.max(...rows.map((r) => r.peers)),
        ],
        suggestions: [Math.min(...suggestions), Math.max(...suggestions)],
        firstAfterSeedMs: round(firstAfterSeedMs),
        p50Ms: round(percentile(times, 0.5)),
        p95Ms: round(percentile(times, 0.95)),
        samplesMs: times.map(round),
      })
    }
    const {
      rows: [{ pg }],
    } = await db.query("SELECT version() AS pg")
    return {
      schema: 1,
      backend: "local in-memory PGlite + pgvector; not deployed infrastructure",
      engine: pg,
      node: process.version,
      platform: platform() + "/" + arch(),
      cpu: cpus()[0]?.model,
      runs,
      warmups,
      distinctQuerySources: 12,
      dimensions: 512,
      corpus:
        "three balanced categories, half found/lost; both modalities, 31 synthetic prototypes, shared wording and attributes, two adjacency pairs; sequential queries, all passing rows returned",
      elapsed:
        "query submission with precomputed vectors to receipt of ordered eligible peers plus explanations",
      observations,
    }
  } finally {
    await db.close()
  }
}
if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url)
  console.log(JSON.stringify(await runLatency(), null, 2))
