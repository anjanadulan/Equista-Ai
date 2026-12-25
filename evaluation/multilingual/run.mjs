/**
 * Scores the held-out families with the frozen settings: match_ranker() from the migration, and the
 * cutoffs in calibration.json for the methods that have none of their own.
 *
 *   node evaluation/multilingual/run.mjs           compares with the recorded results.json
 *   node evaluation/multilingual/run.mjs --record  writes results.json
 */
import assert from "node:assert/strict"
import { readFile, writeFile } from "node:fs/promises"
import { pathToFileURL } from "node:url"
import { reportAttributes } from "../../lib/matching/attributes.ts"
import { JINA_EMBEDDING_VERSION, MATCH_RANKER, matchConfidence } from "../../lib/matching/model.ts"
import { LANGUAGE_NAMES, LANGUAGES, loadDataset, splitReports } from "./dataset.mjs"
import { averagePrecision, compare, evaluate } from "./metrics.mjs"
import { allPairs, openEvaluation, suggestions } from "./systems.mjs"
import { withVectors } from "./vectors.mjs"

const recorded = new URL("results.json", import.meta.url)

/** The five suggestions the app itself would save for each lost report. */
async function published(db, lost, found) {
  const keys = new Map(found.map(({ id, key }) => [id, key]))
  for (const { id } of lost) await db.query("SELECT equista.publish_matching_candidates($1,1)", [id])
  const { rows } = await db.query("SELECT lost_id, found_id FROM equista.active_match_candidates ORDER BY lost_id, score DESC, found_id")
  const saved = Map.groupBy(rows, ({ lost_id }) => lost_id)
  return lost.map(({ id }) => (saved.get(id) ?? []).map(({ found_id }) => keys.get(found_id)))
}

/** Of the suggestions on screen, how many carry each label and how many of those are right. */
function bands(queries, cutoff) {
  const shown = queries.flatMap(({ answer, candidates }) =>
    candidates
      .filter(({ evidence }) => evidence >= cutoff)
      .slice(0, 5)
      .map(({ key, score }) => ({ band: matchConfidence(score), correct: key === answer, noMatch: answer === null }))
  )
  return Object.fromEntries(
    ["Strong match", "Possible match"].map((band) => {
      const rows = shown.filter((row) => row.band === band)
      return [band, {
        shown: rows.length,
        correct: rows.filter(({ correct }) => correct).length,
        onNoMatchQueries: rows.filter(({ noMatch }) => noMatch).length,
      }]
    })
  )
}

/**
 * The same comparison when every report has one place and time. Those were invented, and v2 and v3 use
 * them to order suggestions; v3 also marks a pair down when the item was found before it was lost.
 */
async function withoutPlaceAndTime(found, lost, cutoffs) {
  const same = (report) => ({ ...report, zone: "library", at: "2026-11-10T03:00:00.000Z" })
  const evaluation = await openEvaluation({ found: found.map(same), lost: lost.map(same) })
  try {
    const combinedV2 = evaluate(suggestions(await evaluation.combinedV2(), cutoffs.combinedV2))
    await evaluation.prepareV3()
    return { combinedV2, combinedV3: evaluate(suggestions(await evaluation.combinedV3(), cutoffs.combinedV3)) }
  } finally {
    await evaluation.close()
  }
}

export async function runHeldOut() {
  const dataset = await loadDataset()
  const calibration = JSON.parse(await readFile(new URL("calibration.json", import.meta.url), "utf8"))
  const reports = splitReports(dataset, "heldout")
  const found = await withVectors(reports.found)
  const lost = await withVectors(reports.lost)
  const evaluation = await openEvaluation({ found, lost })
  try {
    const keywordOld = suggestions(await evaluation.keywordOld())
    const keywordNew = suggestions(await evaluation.keywordNew())
    const embeddings = await evaluation.embeddings()
    const v2 = await evaluation.combinedV2()
    const v2Cutoff = await evaluation.v2Cutoff()
    await evaluation.prepareV3()
    const ranker = await evaluation.ranker()
    const v3 = await evaluation.combinedV3()
    const shownV3 = suggestions(v3, ranker.cutoff)
    assert.equal(ranker.version, MATCH_RANKER)
    assert.deepEqual(
      await published(evaluation.db, lost, found),
      shownV3.map(({ shown }) => shown),
      "The app would save other suggestions"
    )

    const methods = {
      keywordOld,
      keywordNew,
      embeddings: suggestions(embeddings, calibration.cutoffs.embeddings.cutoff),
      combinedV2: suggestions(v2, v2Cutoff),
      combinedV2Recalibrated: suggestions(v2, calibration.cutoffs.combinedV2.cutoff),
      combinedV3: shownV3,
    }
    const report = (queries) => ({
      overall: evaluate(queries),
      languages: Object.fromEntries(
        LANGUAGES.map((language) => [language, evaluate(queries.filter((query) => query.language === language))])
      ),
    })
    return {
      dataset: dataset.sha256,
      model: JINA_EMBEDDING_VERSION,
      ranker,
      foundListings: found.length,
      methods: Object.fromEntries(Object.entries(methods).map(([name, queries]) => [name, report(queries)])),
      // The same methods when the cutoff is ignored: how good is the order alone?
      orderOnly: Object.fromEntries(
        Object.entries({ embeddings, combinedV2: v2, combinedV3: v3 }).map(([name, queries]) => {
          const { hitAt1, hitAt5, mrr } = evaluate(suggestions(queries))
          return [name, { hitAt1, hitAt5, mrr, averagePrecision: averagePrecision(allPairs(queries)) }]
        })
      ),
      combinedV3Minus: {
        combinedV2: compare(methods.combinedV2, shownV3),
        combinedV2Recalibrated: compare(methods.combinedV2Recalibrated, shownV3),
        embeddings: compare(methods.embeddings, shownV3),
      },
      bands: bands(v3, ranker.cutoff),
      withoutPlaceAndTime: await withoutPlaceAndTime(found, lost, { combinedV2: v2Cutoff, combinedV3: ranker.cutoff }),
      // How many lost reports named an item and a colour that lib/language knows.
      wordsRecognised: Object.fromEntries(
        LANGUAGES.map((language) => {
          const known = lost
            .filter((report) => report.language === language)
            .map(({ title, summary }) => reportAttributes(title, summary))
          return [language, {
            reports: known.length,
            item: known.filter(({ item }) => item).length,
            color: known.filter(({ colors }) => colors.length > 0).length,
          }]
        })
      ),
      missed: shownV3.flatMap(({ key, answer, shown }, index) => {
        if (answer === null || shown[0] === answer) return []
        const place = v3[index].candidates.findIndex((candidate) => candidate.key === answer)
        return [{ query: key, shown, answerPlace: place + 1, answerEvidence: v3[index].candidates[place]?.evidence ?? null }]
      }),
      falseSuggestions: shownV3.flatMap(({ key, answer, shown }) => (answer === null && shown.length ? [{ query: key, shown }] : [])),
    }
  } finally {
    await evaluation.close()
  }
}

const percent = (value) => (value * 100).toFixed(1).replace(/\.0$/, "")

/** Markdown tables, so the document can be checked against the run. */
function tables(result) {
  const share = ({ value, count, of, interval }) =>
    `${percent(value)}% (${count}/${of}) [${interval.map(percent).join("–")}]`
  const average = ({ value, interval }) => `${value.toFixed(3)} [${interval.map((end) => end.toFixed(3)).join("–")}]`
  const lines = ["| Method | Hit@1 | Hit@5 | MRR | False suggestions | Wrong per query |", "| --- | --- | --- | --- | --- | --- |"]
  for (const [name, { overall }] of Object.entries(result.methods))
    lines.push(`| ${name} | ${share(overall.hitAt1)} | ${share(overall.hitAt5)} | ${average(overall.mrr)} | ${share(overall.falseRate)} | ${average(overall.wrongShown)} |`)
  for (const measure of ["hitAt1", "hitAt5", "mrr", "falseRate"]) {
    lines.push("", `| ${measure} | ${LANGUAGES.map((id) => LANGUAGE_NAMES[id]).join(" | ")} |`, "| --- |" + " --- |".repeat(LANGUAGES.length))
    for (const [name, { languages }] of Object.entries(result.methods))
      lines.push(`| ${name} | ${LANGUAGES.map((id) => (measure === "mrr" ? average : share)(languages[id][measure])).join(" | ")} |`)
  }
  return lines.join("\n")
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const result = await runHeldOut()
  if (process.argv.includes("--record")) await writeFile(recorded, JSON.stringify(result, null, 2) + "\n")
  else {
    assert.deepEqual(result, JSON.parse(await readFile(recorded, "utf8")), "Different from results.json")
    console.log("Same as results.json\n")
  }
  console.log(tables(result))
  const { orderOnly, combinedV3Minus, bands, withoutPlaceAndTime, wordsRecognised } = result
  console.log(JSON.stringify({ orderOnly, combinedV3Minus, bands, withoutPlaceAndTime, wordsRecognised }, null, 1))
}
