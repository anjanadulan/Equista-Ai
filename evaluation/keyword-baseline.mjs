import assert from "node:assert/strict"
import { randomUUID } from "node:crypto"
import { readFile } from "node:fs/promises"
import { pathToFileURL } from "node:url"

import { directPool, transaction } from "../db/admin.mjs"

const splits = ["train", "validation", "test"]
const sample = new URL("./keyword-items.json", import.meta.url)

function validateSample({ version, items }) {
  assert.equal(version, 1)
  assert.equal(items.length, 27)
  assert.equal(
    new Set(items.map(({ id }) => id)).size,
    items.length,
    "Physical item IDs must be unique"
  )
  for (const item of items) {
    assert.match(item.id, /^[a-z]{2}\d{2}$/)
    assert.ok(splits.includes(item.split), "Every physical item needs a split")
    assert.ok(
      item.lost?.title && item.lost.summary && item.lost.keywords,
      "Missing lost query"
    )
    if (item.found)
      assert.ok(
        item.found.title && item.found.summary,
        "Incomplete found description"
      )
  }
  for (const split of splits) {
    const group = items.filter((item) => item.split === split)
    assert.equal(group.length, 9, split + " needs nine items")
    const categories = new Set(group.map(({ category }) => category))
    assert.equal(categories.size, 3, split + " needs three categories")
    for (const category of categories) {
      const sameCategory = group.filter((item) => item.category === category)
      assert.equal(sameCategory.length, 3)
      assert.equal(
        sameCategory.filter(({ found }) => Boolean(found)).length,
        2,
        "Keep two lookalike candidates and one unpaired query per category"
      )
    }
  }
}

function reportId(itemId) {
  const suffix = Buffer.from(itemId).toString("hex").padStart(12, "0")
  return "00000000-0000-4000-8000-" + suffix
}

function summarize(split, queries) {
  const paired = queries.filter(({ paired }) => paired)
  const unpaired = queries.filter(({ paired }) => !paired)
  return {
    split,
    pairedQueries: paired.length,
    noMatchQueries: unpaired.length,
    hitAt5:
      paired.filter(({ rank }) => rank !== null && rank <= 5).length /
      paired.length,
    meanReciprocalRank:
      paired.reduce(
        (sum, { rank }) => sum + (rank === null ? 0 : 1 / rank),
        0
      ) / paired.length,
    falseSuggestionRate:
      unpaired.filter(({ candidates }) => candidates.length > 0).length /
      unpaired.length,
    queries,
  }
}

async function evaluateSplit(db, split, items, actor) {
  const corpus = items.flatMap((item, index) =>
    item.found
      ? [
          {
            id: reportId(item.id),
            title: item.found.title,
            summary: item.found.summary,
            category_id: item.categoryId,
            zone_id: item.zoneId,
            event_at: new Date(
              Date.UTC(2026, 10, 1 + index, 2, 30)
            ).toISOString(),
          },
        ]
      : []
  )
  const sources = items.map((item) => ({
    id: item.id,
    keyword: item.lost.keywords,
    category_id: item.categoryId,
  }))
  await db.query("SAVEPOINT keyword_split")
  await db.query(
    `
    INSERT INTO equista.reports (id, owner_id, kind)
    SELECT id, $2, 'Found' FROM jsonb_to_recordset($1::jsonb) AS fixture(id uuid)
  `,
    [JSON.stringify(corpus), actor]
  )
  await db.query(
    `
    INSERT INTO equista.report_revisions
      (report_id, revision, category_id, zone_id, event_at, title, safe_summary, private_details)
    SELECT id, 1, category_id, zone_id, event_at, title, summary, ''
    FROM jsonb_to_recordset($1::jsonb) AS fixture(
      id uuid, category_id uuid, zone_id uuid, event_at timestamptz, title text, summary text
    )
  `,
    [JSON.stringify(corpus)]
  )

  const { rows } = await db.query(
    `
    SELECT source.id,
      coalesce(array_agg(listing.id ORDER BY listing.ordinality) FILTER (WHERE listing.id IS NOT NULL), '{}') AS candidates
    FROM jsonb_to_recordset($1::jsonb) AS source(id text, keyword text, category_id uuid)
    LEFT JOIN LATERAL equista.search_listings(source.keyword, 'Found', source.category_id, NULL, NULL, $2, 0)
      WITH ORDINALITY AS listing ON true
    GROUP BY source.id
    ORDER BY source.id
  `,
    [JSON.stringify(sources), corpus.length]
  )
  await db.query("ROLLBACK TO SAVEPOINT keyword_split")
  await db.query("RELEASE SAVEPOINT keyword_split")

  const itemByReport = new Map(
    items.filter((item) => item.found).map(({ id }) => [reportId(id), id])
  )
  const queries = rows.map(({ id, candidates }) => {
    const candidateIds = candidates.map((candidate) =>
      itemByReport.get(candidate)
    )
    assert.ok(candidateIds.every(Boolean), "Candidate escaped the split")
    const rank = candidateIds.indexOf(id) + 1
    return {
      id,
      paired: itemByReport.has(reportId(id)),
      rank: rank || null,
      candidates: candidateIds,
    }
  })
  return summarize(split, queries)
}

export async function runKeywordBaseline(db) {
  const data = JSON.parse(await readFile(sample, "utf8"))
  validateSample(data)
  await db.query("SELECT pg_advisory_xact_lock(1855627294, 2)")
  const {
    rows: [state],
  } = await db.query(
    "SELECT EXISTS (SELECT 1 FROM equista.reports) AS has_reports"
  )
  if (state.has_reports)
    throw new Error(
      "Run the keyword baseline on a clean development database with no reports."
    )

  const { rows: categories } = await db.query(
    "SELECT id, slug FROM equista.categories WHERE retired_at IS NULL"
  )
  const { rows: zones } = await db.query(
    "SELECT id, slug FROM equista.zones WHERE retired_at IS NULL"
  )
  const categoryIds = new Map(categories.map(({ id, slug }) => [slug, id]))
  const zoneIds = new Map(zones.map(({ id, slug }) => [slug, id]))
  const items = data.items.map((item) => {
    const categoryId = categoryIds.get(item.category)
    const zoneId = zoneIds.get(item.zone)
    if (!categoryId || !zoneId)
      throw new Error(
        "Run npm run db:seed to add the sample categories and zones."
      )
    return { ...item, categoryId, zoneId }
  })

  const actor = randomUUID()
  await db.query(
    "INSERT INTO equista.profiles (id, display_name) VALUES ($1, 'Keyword baseline')",
    [actor]
  )
  await db.query("SELECT set_config('equista.actor_id', $1, true)", [actor])
  const results = []
  for (const split of splits) {
    results.push(
      await evaluateSplit(
        db,
        split,
        items.filter((item) => item.split === split),
        actor
      )
    )
  }
  return { sampleVersion: data.version, results }
}

if (
  process.argv[1] &&
  pathToFileURL(process.argv[1]).href === import.meta.url
) {
  let pool
  try {
    if (process.env.NEON_BRANCH === "production") {
      throw new Error("Use a Neon development branch for the keyword baseline.")
    }
    pool = directPool()
    const output = await transaction(pool, runKeywordBaseline, {
      rollback: true,
    })
    console.log(JSON.stringify(output, null, 2))
  } catch (error) {
    console.error(error.message)
    process.exitCode = 1
  } finally {
    if (pool) await pool.end()
  }
}
