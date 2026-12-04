import assert from "node:assert/strict"
import { createHash } from "node:crypto"
import { readFile } from "node:fs/promises"
import { pathToFileURL } from "node:url"
import {
  JINA_EMBEDDING_VERSION,
  STRONG_MATCH_THRESHOLD,
} from "../lib/matching/model.ts"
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
  for (const report of reports) {
    await tx.query(
      "UPDATE equista.matching_jobs SET attributes=$2 WHERE report_id=$1",
      [report.id, JSON.stringify(report.attributes)]
    )
  }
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
      assert.ok(found?.side === "found", "Candidate crossed split/direction")
      for (const [mode, feature] of [
        ["text", "text"],
        ["image", "image"],
        ["combined", null],
        ["withoutContext", null],
      ]) {
        if (feature && found.category !== q.category) continue
        const gate = feature
          ? roundScore(r.factors[feature].value)
          : r.evidence_score
        modes[mode].push({
          id: found.itemId,
          peerId: found.id,
          evidence: gate,
          score: mode === "combined" ? r.score : gate,
          factors: r.factors,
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
        factors: r.factors,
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

const roundScore = (value) => Math.round(value * 1_000_000) / 1_000_000
const calibrationRows = (queries) =>
  queries.flatMap((q) =>
    [...q.modes.combined, ...q.modes.noQueryPhoto].map((candidate) => ({
      ...candidate,
      correct: candidate.id === q.id,
    }))
  )

function blend(factors, weights, includeContext) {
  let total = 0
  let available = 0
  for (const [feature, weight] of Object.entries(weights)) {
    if (
      !(feature in factors) ||
      (!includeContext && ["location", "time"].includes(feature))
    )
      continue
    total += factors[feature].value * weight
    available += weight
  }
  return roundScore((total / available) * factors.category.value)
}

function calibrateHybrid(queries) {
  const rows = calibrationRows(queries)
  const candidates = []
  // Predefined grid over relative shares. Selection sees only validation pairs.
  for (const [image, text, lexical, attributes] of [
    [20, 24, 36, 10],
    [32, 26, 24, 8],
    [12, 20, 48, 10],
    [8, 18, 56, 8],
    [18, 34, 30, 8],
    [16, 20, 38, 16],
    [12, 32, 30, 16],
  ]) {
    for (const [location, time] of [
      [5, 5],
      [7, 3],
      [3, 7],
    ]) {
      const weights = Object.fromEntries(
        Object.entries({
          image,
          text,
          lexical,
          item: attributes / 4,
          color: attributes / 4,
          material: attributes / 4,
          shape: attributes / 4,
          location,
          time,
        }).map(([feature, share]) => [feature, share / 100])
      )
      const scored = rows.map(({ factors, correct }) => ({
        score: blend(factors, weights, false),
        correct,
        rankScore: blend(factors, weights, true),
      }))
      const { cutoff, f05 } = chooseCutoff(scored)
      const eligible = scored.filter((row) => row.score >= cutoff)
      const strongRows = eligible.map(({ rankScore, correct }) => ({
        score: rankScore,
        correct,
      }))
      const positiveScores = strongRows
        .filter(({ correct }) => correct)
        .map(({ score }) => score)
        .sort((a, b) => a - b)
      const strong = strongRows.some((row) => !row.correct)
        ? chooseCutoff(strongRows)
        : {
            cutoff: positiveScores[Math.floor(positiveScores.length / 2)],
            f05: null,
          }
      candidates.push({ weights, cutoff, f05, strong })
    }
  }
  return candidates.sort((a, b) => b.f05 - a.f05)[0]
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

export async function runHeldout(cache, { validationOnly = false } = {}) {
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
    const calibration = calibrateHybrid(validation)
    if (validationOnly) return calibration
    const calibrated = Object.fromEntries(
      ["text", "image"].map((mode) => [
        mode,
        chooseCutoff(
          validation.flatMap((q) =>
            q.modes[mode].map((c) => ({
              score: c.evidence,
              correct: c.id === q.id,
            }))
          )
        ).cutoff,
      ])
    )
    const {
      rows: [{ cutoff, weights }],
    } = await db.query(
      "SELECT equista.combined_match_cutoff()::float8 AS cutoff, equista.combined_match_weights() AS weights"
    )
    if (!cache) {
      assert.deepEqual(
        weights,
        calibration.weights,
        "Freeze validation-selected weights in SQL"
      )
      assert.equal(
        cutoff,
        calibration.cutoff,
        "Freeze validation-selected cutoff in SQL"
      )
      assert.equal(
        STRONG_MATCH_THRESHOLD,
        calibration.strong.cutoff,
        "Freeze validation-selected band threshold"
      )
    }
    for (const entry of calibrationRows(validation)) {
      assert.equal(entry.score, blend(entry.factors, weights, true))
      assert.equal(entry.evidence, blend(entry.factors, weights, false))
    }
    const cutoffs = { ...calibrated, combined: cutoff }
    const testing = await load("test")
    const results = Object.fromEntries(
      ["keyword", ...modalities].map((m) => {
        const queries = ranked(testing, cutoffs, m)
        return [m, { ...summarize(queries), queries }]
      })
    )
    return {
      schema: 2,
      ranker: "combined-v2",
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
      strongMatchThreshold: STRONG_MATCH_THRESHOLD,
      weights,
      validation: cache
        ? null
        : { f05: calibration.f05, strongF05: calibration.strong.f05 },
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
  const validationOnly = extra.length === 1 && extra[0] === "--calibrate"
  if (
    extra.length &&
    !validationOnly &&
    (extra.length !== 2 || extra[0] !== "--cache")
  )
    throw new Error(
      "Usage: node evaluation/wave7-heldout.mjs [--calibrate | --cache offline-vectors.json]"
    )
  const result = await runHeldout(
    extra[0] === "--cache"
      ? JSON.parse(await readFile(extra[1], "utf8"))
      : undefined,
    { validationOnly }
  )
  console.log(JSON.stringify(result, null, 2))
}
