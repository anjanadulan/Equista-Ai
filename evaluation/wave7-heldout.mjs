import assert from "node:assert/strict"
import { createHash } from "node:crypto"
import { readFile } from "node:fs/promises"
import { pathToFileURL } from "node:url"
import { JINA_EMBEDDING_VERSION } from "../lib/matching/model.ts"
import { chooseCutoff, seedReports } from "./ranking.mjs"
import { openIsolatedDatabase } from "./wave7-db.mjs"
import {
  assertItemSplits,
  reportsFor,
  textControl,
  imageControl,
  sha256,
} from "./wave7-inputs.mjs"

const controls = (k, x) =>
  k.startsWith("text:") ? textControl(x) : imageControl(x)
const modalities = [
  "text",
  "image",
  "combined",
  "withoutContext",
  "noQueryPhoto",
  "noQueryPhotoWithoutContext",
  "noQueryPhotoImageOnly",
]
const keyOf = (m) =>
  m === "noQueryPhotoImageOnly"
    ? "image"
    : m === "text"
      ? "text"
      : m === "image"
        ? "image"
        : "combined"
const sampleUrl = new URL("keyword-items.json", import.meta.url)

export function summarize(queries) {
  const paired = queries.filter((q) => q.paired),
    absent = queries.filter((q) => !q.paired)
  assert.ok(
    paired.length && absent.length,
    "Evaluation requires both positive and no-match queries"
  )
  const ranks = paired.map((q) => q.candidates.indexOf(q.id) + 1)
  const hitsAt5 = ranks.filter((r) => r >= 1 && r <= 5).length
  const falseQueries = absent.filter((q) => q.candidates.length).length
  return {
    paired: paired.length,
    noMatch: absent.length,
    hitsAt5,
    hitAt5: hitsAt5 / paired.length,
    mrr: ranks.reduce((s, r) => s + (r ? 1 / r : 0), 0) / paired.length,
    falseQueries,
    falseSuggestionRate: falseQueries / absent.length,
  }
}

async function inspectSplit(tx, reports) {
  await seedReports(tx, reports)
  const byId = new Map(reports.map((r) => [r.id, r]))
  const queries = []
  const search = (q) => {
    return tx.query(
      "SELECT id FROM equista.search_listings($1,'Found',(SELECT id FROM equista.categories WHERE slug=$2),NULL,NULL,100,0) WITH ORDINALITY ORDER BY ordinality",
      [q.keywords, q.category]
    )
  }
  for (const q of reports.filter((r) => r.side === "lost")) {
    const { rows: keywords } = await search(q)
    const { rows } = await tx.query(
      "SELECT peer_id,score::float8,evidence_score::float8,factors FROM equista.score_matching_pairs($1,true) ORDER BY peer_id",
      [q.id]
    )
    const modes = Object.fromEntries(modalities.map((m) => [m, []]))
    for (const r of rows) {
      const found = byId.get(r.peer_id)
      assert.ok(
        found?.side === "found" && found.category === q.category,
        "Candidate crossed split/category/direction"
      )
      for (const [mode, feature] of [
        ["text", "text"],
        ["image", "image"],
        ["combined", null],
        ["withoutContext", null],
      ]) {
        const gate = feature
          ? Number(r.factors[feature].value.toFixed(6))
          : r.evidence_score
        modes[mode].push({
          id: found.itemId,
          peerId: found.id,
          evidence: gate,
          score: mode === "combined" ? r.score : gate,
        })
      }
    }
    queries.push({
      id: q.itemId,
      reportId: q.id,
      paired: q.paired,
      keyword: keywords.map((r) => byId.get(r.id).itemId),
      modes,
    })
  }
  // Remove only the source photos, leave peer photos intact and invoke the normal scorer again.
  for (const q of queries) {
    await tx.query(
      "DELETE FROM equista.report_embeddings WHERE modality='image' AND report_id=$1",
      [q.reportId]
    )
    await tx.query("DELETE FROM equista.report_photos WHERE report_id=$1", [
      q.reportId,
    ])
    const imageOnly = await tx.query(
      "SELECT * FROM equista.rank_clip($1,$2,'image',100)",
      [q.reportId, JINA_EMBEDDING_VERSION]
    )
    assert.equal(
      imageOnly.rows.length,
      0,
      "Image-only retrieval must abstain when the source has no image"
    )
    const { rows } = await tx.query(
      "SELECT peer_id,score::float8,evidence_score::float8,factors FROM equista.score_matching_pairs($1,true)",
      [q.reportId]
    )
    for (const r of rows) {
      assert.ok(!("image" in r.factors) && "text" in r.factors)
      const entry = {
        id: byId.get(r.peer_id).itemId,
        peerId: r.peer_id,
        evidence: r.evidence_score,
        score: r.score,
      }
      q.modes.noQueryPhoto.push(entry)
      q.modes.noQueryPhotoWithoutContext.push({
        ...entry,
        score: entry.evidence,
      })
    }
  }
  // Simulate a complete provider outage: reports stay searchable without *any* ready embeddings.
  await tx.exec(
    "UPDATE equista.matching_jobs SET state='failed',last_error='jina_unavailable'; DELETE FROM equista.report_embeddings"
  )
  for (const q of queries) {
    const { rows: hits } = await search(byId.get(q.reportId))
    assert.deepEqual(
      hits.map((r) => byId.get(r.id).itemId),
      q.keyword,
      "Keyword fallback changed during simulated outage"
    )
    const { rows: ranked } = await tx.query(
      "SELECT peer_id FROM equista.score_matching_pairs($1,true)",
      [q.reportId]
    )
    assert.equal(ranked.length, 0, "No unready predictions may be shown")
  }
  return queries
}

function ranked(queries, cutoffs, m) {
  return queries.map((q) => ({
    id: q.id,
    paired: q.paired,
    candidates:
      m === "keyword"
        ? q.keyword
        : q.modes[m]
            .filter((c) => c.evidence >= cutoffs[keyOf(m)])
            .sort(
              (a, b) =>
                b.score - a.score ||
                (a.peerId < b.peerId ? -1 : a.peerId > b.peerId ? 1 : 0)
            )
            .map((c) => c.id),
  }))
}

// Optional *offline* replay, not a service client. Never load keys or fetch embeddings.
function cacheEncoder(cache) {
  assert.equal(cache.model, JINA_EMBEDDING_VERSION)
  assert.equal(cache.task, "text-matching")
  return (k) => {
    const v = cache.vectors?.[k]
    assert.ok(
      Array.isArray(v) &&
        v.length === 512 &&
        v.every(Number.isFinite) &&
        v.some((n) => n !== 0),
      "Missing/invalid cached vector: " + k
    )
    return v
  }
}

export async function runHeldout(cache) {
  const sample = await readFile(sampleUrl)
  const { items } = JSON.parse(sample)
  assertItemSplits(items)
  const db = await openIsolatedDatabase()
  try {
    const digest = createHash("sha256").update(sample)
    const get = cache ? cacheEncoder(cache) : controls
    async function load(split) {
      const reports = await reportsFor(items, split, get, digest)
      return db.transaction(async (tx) => {
        await tx.exec("SAVEPOINT evaluation_split")
        const queries = await inspectSplit(tx, reports)
        await tx.exec("ROLLBACK TO SAVEPOINT evaluation_split")
        return queries
      })
    }
    // Freeze each control's validation-only F0.5 operating point BEFORE generating/reading test vectors.
    const validation = await load("validation")
    const calibrated = Object.fromEntries(
      ["text", "image", "combined"].map((mode) => [
        mode,
        chooseCutoff(
          validation.flatMap((q) =>
            (mode === "combined"
              ? [...q.modes.combined, ...q.modes.noQueryPhoto]
              : q.modes[mode]
            ).map((c) => ({ score: c.evidence, correct: c.id === q.id }))
          )
        ).cutoff,
      ])
    )
    const {
      rows: [{ cutoff }],
    } = await db.query(
      "SELECT equista.combined_match_cutoff()::float8 AS cutoff"
    )
    const cutoffs = cache ? { ...calibrated, combined: cutoff } : calibrated
    const testing = await load("test")
    const results = Object.fromEntries(
      ["keyword", ...modalities].map((m) => {
        const queries = ranked(testing, cutoffs, m)
        return [m, { ...summarize(queries), queries }]
      })
    )
    return {
      schema: 1,
      encoder: cache
        ? "supplied-offline-cache; provenance not independently verified"
        : "deterministic lexical and pixel controls; NOT Jina",
      model: cache ? cache.model : null,
      providerOutageKeywordChecks: testing.length,
      sampleSha256: sha256(sample),
      inputsSha256: digest.digest("hex"),
      split: "test",
      cutoffs,
      productionCombinedCutoff: cutoff,
      results,
    }
  } finally {
    await db.close()
  }
}

if (
  process.argv[1] &&
  pathToFileURL(process.argv[1]).href === import.meta.url
) {
  const extra = process.argv.slice(2)
  if (extra.length && (extra.length !== 2 || extra[0] !== "--cache"))
    throw new Error(
      "Usage: node evaluation/wave7-heldout.mjs [--cache offline-vectors.json]"
    )
  const result = await runHeldout(
    extra.length ? JSON.parse(await readFile(extra[1], "utf8")) : undefined
  )
  console.log(JSON.stringify(result, null, 2))
}
