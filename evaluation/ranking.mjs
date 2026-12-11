import assert from "node:assert/strict"
import { createHash } from "node:crypto"
import { readdir, readFile } from "node:fs/promises"
import { pathToFileURL } from "node:url"
import { PGlite } from "@electric-sql/pglite"
import { vector } from "@electric-sql/pglite-pgvector"
import { JINA_EMBEDDING_VERSION } from "../lib/matching/model.ts"
import { matchingText } from "../workers/matching/processing.ts"
import { approveTerms, jinaEmbedding } from "../workers/matching/providers.ts"

const migrations = new URL("../db/migrations/", import.meta.url)
const actor = "00000000-0000-4000-8000-000000000001"
const hour = 60 * 60 * 1000
const date = Date.UTC(2026, 10, 1, 2, 30)
const backpack = {
  id: "smoke-backpack",
  category: "bags",
  zone: "lab",
  lost: {
    title: "Black nylon backpack",
    summary: "Black backpack with a front pocket.",
  },
  found: {
    title: "Black backpack",
    summary: "Nylon backpack with a front zipper pocket.",
  },
}

export function chooseCutoff(rows) {
  assert(
    rows.some(({ correct }) => correct),
    "Validation needs true pairs"
  )
  assert(
    rows.some(({ correct }) => !correct),
    "Validation needs distractors"
  )

  // F0.5 = 5 TP / (5 TP + FN + 4 FP). These integer cross-products break ties exactly.
  const boundaries = [...new Set(rows.map(({ score }) => score))].sort(
    (a, b) => b - a
  )
  let best
  for (const cutoff of boundaries) {
    let truePositive = 0
    let falsePositive = 0
    let falseNegative = 0
    for (const { score, correct } of rows) {
      if (score >= cutoff) {
        if (correct) truePositive++
        else falsePositive++
      } else if (correct) falseNegative++
    }
    const numerator = 5 * truePositive
    const denominator = numerator + falseNegative + 4 * falsePositive
    if (!best || numerator * best.denominator > best.numerator * denominator)
      best = { cutoff, numerator, denominator }
  }
  // Keep the chosen validation decisions at the lower edge of their score interval.
  const highestExcluded = boundaries.find((score) => score < best.cutoff)
  const cutoff =
    highestExcluded === undefined
      ? best.cutoff
      : (Math.round(highestExcluded * 1_000_000) + 1) / 1_000_000
  return { cutoff, f05: best.numerator / best.denominator }
}

function summarize(queries, cutoff) {
  const paired = queries.filter(({ paired }) => paired)
  const unpaired = queries.filter(({ paired }) => !paired)
  const ranks = paired.map(
    ({ candidates }) =>
      candidates
        .filter(({ evidenceScore }) => evidenceScore >= cutoff)
        .findIndex(({ correct }) => correct) + 1
  )
  return {
    pairedQueries: paired.length,
    noMatchQueries: unpaired.length,
    hitAt5:
      ranks.filter((rank) => rank >= 1 && rank <= 5).length / paired.length,
    meanReciprocalRank:
      ranks.reduce((sum, rank) => sum + (rank ? 1 / rank : 0), 0) /
      paired.length,
    falseSuggestionRate:
      unpaired.filter(({ candidates }) =>
        candidates.some(({ evidenceScore }) => evidenceScore >= cutoff)
      ).length / unpaired.length,
  }
}

function fixtureReports(items, firstId = 100) {
  const counts = new Map()
  return items.flatMap((item, index) => {
    const categoryIndex = counts.get(item.category) ?? 0
    counts.set(item.category, categoryIndex + 1)
    return ["lost", "found"].flatMap((side, sideIndex) => {
      if (!item[side]) return []
      const elapsed =
        [0, 30, 52][categoryIndex] + (sideIndex ? [6, 18, 0][categoryIndex] : 0)
      return [
        {
          ...item[side],
          id:
            "00000000-0000-4000-8000-" +
            String(firstId + index * 2 + sideIndex).padStart(12, "0"),
          itemId: item.id,
          side,
          category: item.category,
          zone: item.zone,
          at: new Date(date + elapsed * hour).toISOString(),
          photoName: item.id + "-" + side + ".webp",
          paired: Boolean(item.found),
        },
      ]
    })
  })
}

async function inputVectors(reports, embed, digest) {
  const cachedText = new Map()
  for (const report of reports) {
    const photo = await readFile(
      new URL("ranking-photos/" + report.photoName, import.meta.url)
    )
    digest.update(report.photoName).update(photo)
    report.bytes = photo.length
    const text = matchingText(
      approveTerms(report.title, report.summary, report.category)
    )
    if (!cachedText.has(text)) {
      cachedText.set(text, await embed({ text }))
    }
    report.text = cachedText.get(text)
    report.image = await embed({ body: photo })
  }
}

export async function seedReports(db, reports) {
  const idForTaxonomy = async (slugs, sql) => {
    const ids = new Map()
    for (const slug of new Set(slugs)) {
      const {
        rows: [row],
      } = await db.query(sql, [slug])
      ids.set(slug, row.id)
    }
    return ids
  }
  const categories = await idForTaxonomy(
    reports.map(({ category }) => category),
    "INSERT INTO equista.categories (slug, name) VALUES ($1,$1) ON CONFLICT (slug) DO UPDATE SET name=excluded.name RETURNING id"
  )
  const zones = await idForTaxonomy(
    reports.map(({ zone }) => zone),
    "INSERT INTO equista.zones (slug, name) VALUES ($1,$1) ON CONFLICT (slug) DO UPDATE SET name=excluded.name RETURNING id"
  )
  for (const report of reports) {
    const {
      rows: [saved],
    } = await db.query(
      `
      SELECT * FROM equista.save_report_with_matching_consent(
        $1,$2,NULL,$3,$4,$5,'',$6,$7,$8,'replace',$9,$10,true,$11
      )
    `,
      [
        actor,
        report.id,
        report.side === "lost" ? "Lost" : "Found",
        report.title,
        report.summary,
        categories.get(report.category),
        zones.get(report.zone),
        report.at,
        "reports/" + report.id + "/" + report.id + ".webp",
        report.bytes,
        JINA_EMBEDDING_VERSION,
      ]
    )
    assert.equal(saved.result, "saved")
    await db.query(
      `
      INSERT INTO equista.report_embeddings (report_id, revision, modality, model_version, embedding)
      VALUES ($1,1,'text',$2,$3::public.vector), ($1,1,'image',$2,$4::public.vector)
    `,
      [
        report.id,
        JINA_EMBEDDING_VERSION,
        JSON.stringify(report.text),
        JSON.stringify(report.image),
      ]
    )
    await db.query(
      "UPDATE equista.matching_jobs SET state='complete', attributes='null'::jsonb WHERE report_id=$1",
      [report.id]
    )
  }
}

async function scores(db, reports, images) {
  const byId = new Map(reports.map((report) => [report.id, report]))
  return Promise.all(
    reports
      .filter(({ side }) => side === "lost")
      .map(async (source) => {
        const { rows } = await db.query(
          `
      SELECT ranked.peer_id, ranked.score::float8, ranked.evidence_score::float8
      FROM equista.score_matching_pairs($1,$2) AS ranked
      ORDER BY ranked.score DESC, ranked.peer_id
    `,
          [source.id, images]
        )
        return {
          id: source.itemId,
          paired: source.paired,
          candidates: rows.map(({ peer_id, score, evidence_score }) => ({
            id: byId.get(peer_id).itemId,
            correct: byId.get(peer_id).itemId === source.itemId,
            score,
            evidenceScore: evidence_score,
          })),
        }
      })
  )
}

export async function evaluateRanking(embed) {
  const sample = await readFile(new URL("keyword-items.json", import.meta.url))
  const validation = fixtureReports(
    JSON.parse(sample).items.filter(({ split }) => split === "validation")
  )
  const smoke = fixtureReports([backpack], 9990)
  const digest = createHash("sha256").update(sample)
  await inputVectors(validation, embed, digest)
  const dataSha256 = digest.digest("hex")
  await inputVectors(smoke, embed, createHash("sha256"))

  const db = await PGlite.create({ extensions: { vector } })
  try {
    for (const name of (await readdir(migrations)).sort()) {
      await db.exec(await readFile(new URL(name, migrations), "utf8"))
    }
    const {
      rows: [config],
    } = await db.query("SELECT equista.matching_clip_version() AS model")
    assert.equal(config.model, JINA_EMBEDDING_VERSION)
    await db.query(
      "INSERT INTO equista.profiles (id, display_name) VALUES ($1, 'Ranking evaluation')",
      [actor]
    )
    await seedReports(db, validation)
    const photo = await scores(db, validation, true)
    const textOnly = await scores(db, validation, false)
    const { cutoff, f05 } = chooseCutoff(
      [...photo, ...textOnly].flatMap(({ candidates }) =>
        candidates.map(({ evidenceScore, correct }) => ({
          score: evidenceScore,
          correct,
        }))
      )
    )

    // The acceptance pair never enters validation or cutoff selection.
    const smokeResults = await db.transaction(async (tx) => {
      await tx.exec(
        "UPDATE equista.matching_jobs SET state='queued' WHERE state='complete'"
      )
      await seedReports(tx, smoke)
      const [[photoQuery], [textQuery]] = await Promise.all([
        scores(tx, smoke, true),
        scores(tx, smoke, false),
      ])
      return {
        photo: photoQuery.candidates[0],
        textOnly: textQuery.candidates[0],
      }
    })
    return {
      model: JINA_EMBEDDING_VERSION,
      ranker: "combined-v1",
      dataSha256,
      cutoff,
      f05,
      validation: {
        photo: { ...summarize(photo, cutoff), queries: photo },
        textOnly: { ...summarize(textOnly, cutoff), queries: textOnly },
      },
      backpack: smokeResults,
    }
  } finally {
    await db.close()
  }
}

async function run() {
  const key = process.env.JINA_API_KEY?.trim()
  if (!key)
    throw new Error(
      "Set JINA_API_KEY in .env.local to run ranking calibration."
    )
  const result = await evaluateRanking((input) =>
    jinaEmbedding(key, JINA_EMBEDDING_VERSION, input)
  )
  console.log(JSON.stringify(result, null, 2))
  if (
    [result.backpack.photo, result.backpack.textOnly].some(
      ({ evidenceScore }) => evidenceScore < result.cutoff
    )
  )
    throw new Error(
      "The separately labeled backpack smoke pair missed the calibrated cutoff."
    )
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  run().catch((error) => {
    console.error(error.message)
    process.exitCode = 1
  })
}
