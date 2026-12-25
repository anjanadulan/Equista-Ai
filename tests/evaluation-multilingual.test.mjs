import assert from "node:assert/strict"
import { readFile } from "node:fs/promises"
import test from "node:test"
import { LANGUAGES, loadDataset, splitFamilies, splitReports, validateDataset } from "../evaluation/multilingual/dataset.mjs"
import { averagePrecision, bestCutoff, compare, evaluate, strongThreshold } from "../evaluation/multilingual/metrics.mjs"
import { suggestions } from "../evaluation/multilingual/systems.mjs"
import { withVectors } from "../evaluation/multilingual/vectors.mjs"
import { JINA_EMBEDDING_VERSION } from "../lib/matching/model.ts"
import { freshDatabase } from "./db-fixture.mjs"

const readJson = async (name) =>
  JSON.parse(await readFile(new URL("../evaluation/multilingual/" + name, import.meta.url), "utf8"))

test("the dataset is large enough, says it is synthetic, and never splits a lookalike family", async () => {
  const dataset = await loadDataset()
  const calibration = splitReports(dataset, "calibration")
  const heldout = splitReports(dataset, "heldout")
  assert.ok(calibration.found.length + heldout.found.length >= 150)
  assert.ok([...calibration.lost, ...heldout.lost].filter(({ answer }) => answer === null).length >= 40)
  const familiesOf = ({ found, lost }) => new Set([...found, ...lost].map(({ family }) => family))
  assert.ok(familiesOf(calibration).isDisjointFrom(familiesOf(heldout)))
  for (const { lost } of [calibration, heldout])
    for (const language of LANGUAGES) {
      assert.ok(lost.some((query) => query.language === language && query.answer))
      assert.ok(lost.some((query) => query.language === language && !query.answer))
    }

  const ids = dataset.families.map(({ id }) => id)
  assert.deepEqual(splitFamilies([...ids].reverse()).get(ids[0]), splitFamilies(ids).get(ids[0]))
  const moved = structuredClone(dataset)
  moved.families[0].split = moved.families[0].split === "heldout" ? "calibration" : "heldout"
  assert.throws(() => validateDataset(moved), /Wrong split/)
})

test("every text has a stored vector, and a missing one is an error instead of a stand-in", async () => {
  const dataset = await loadDataset()
  for (const split of ["calibration", "heldout"]) {
    const { found, lost } = splitReports(dataset, split)
    for (const { text } of await withVectors([...found, ...lost]))
      assert.ok(Math.abs(Math.hypot(...text) - 1) < 0.01)
  }
  await assert.rejects(withVectors([{ key: "new", title: "Never embedded", summary: "" }]), /No stored vector for new/)
})

test("the migration holds exactly the calibrated numbers the recorded results were made with", async (t) => {
  const db = await freshDatabase()
  t.after(() => db.close())
  const { rows: [{ ranker }] } = await db.query("SELECT equista.match_ranker() AS ranker")
  const [calibration, results, dataset] = await Promise.all([readJson("calibration.json"), readJson("results.json"), loadDataset()])
  assert.deepEqual(ranker, calibration.ranker)
  assert.deepEqual(ranker, results.ranker)
  assert.equal(results.dataset, dataset.sha256)
  assert.equal(results.model, JINA_EMBEDDING_VERSION)
})

test("measures count misses as zero and judge no-match queries separately", () => {
  const query = (answer, shown, family = "a") => ({ answer, shown, family })
  const queries = [query("x", ["x"]), query("y", ["x", "y"]), query("z", [], "b"), query(null, ["x"], "b"), query(null, [])]
  const { hitAt1, hitAt5, mrr, falseRate, wrongShown } = evaluate(queries)
  assert.deepEqual([hitAt1.count, hitAt1.of], [1, 3])
  assert.deepEqual([hitAt5.count, hitAt5.of], [2, 3])
  assert.equal(mrr.value, 0.5)
  assert.deepEqual([falseRate.value, falseRate.of], [0.5, 2])
  assert.equal(wrongShown.value, 0.4)
  assert.ok(hitAt1.interval[0] <= hitAt1.value && hitAt1.value <= hitAt1.interval[1])
  const better = queries.map((row) => ({ ...row, shown: row.answer ? [row.answer] : [] }))
  const difference = compare(queries, better)
  assert.equal(difference.mrr.value, 0.5)
  assert.equal(difference.falseRate.value, -0.5)
})

test("cutoffs come from the pairs, and only the best five above the cutoff are shown", () => {
  const pair = (value, correct) => ({ evidence: value, score: value, correct })
  const pairs = [pair(0.9, true), pair(0.8, true), pair(0.7, false), pair(0.6, true), pair(0.2, false)]
  assert.equal(averagePrecision(pairs), (1 + 1 + 3 / 4) / 3)
  assert.equal(bestCutoff(pairs, 0.5).cutoff, 0.75)
  assert.equal(bestCutoff(pairs, 2).cutoff, 0.4)
  assert.deepEqual(strongThreshold(pairs, 0.95), { strong: 0.8, pairs: 2, correct: 2 })
  const candidates = ["a", "b", "c", "d", "e", "f"].map((key, index) => ({ key, evidence: index === 1 ? 0.1 : 0.8 }))
  assert.deepEqual(suggestions([{ key: "q", candidates }], 0.5)[0].shown, ["a", "c", "d", "e", "f"])
})
