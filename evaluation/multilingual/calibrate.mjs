/**
 * Chooses the numbers of equista.match_ranker() on the calibration families only, scoring every
 * trial with the SQL the app runs. Writes calibration.json and changes nothing else.
 *
 * Not tuned, because this data cannot say anything about them: photo weights and scales (there are
 * no photos), place and time (they were drawn at random), and the category factors.
 */
import { writeFile } from "node:fs/promises"
import { loadDataset, splitReports } from "./dataset.mjs"
import { averagePrecision, bestCutoff, evaluate, strongThreshold } from "./metrics.mjs"
import { allPairs, openEvaluation, suggestions } from "./systems.mjs"
import { withVectors } from "./vectors.mjs"

/** Text keeps its weight, so the balance between text and photos is not moved without photo evidence. */
const trials = {
  "scale.text.0": [0.3, 0.35, 0.4, 0.45, 0.5],
  "scale.text.1": [0.8, 0.85, 0.9, 0.95],
  "weights.item": [0.2, 0.25, 0.3, 0.35, 0.4],
  "weights.color": [0.1, 0.15, 0.2, 0.25, 0.3],
  "weights.material": [0.03, 0.07, 0.12],
  "weights.feature": [0.04, 0.08, 0.15],
  wording_bonus: [0, 0.05, 0.1, 0.2],
  "conflict.item": [0.3, 0.4, 0.5, 0.65],
  "conflict.color": [0.3, 0.45, 0.6, 0.75],
  "conflict.material": [0.7, 0.85, 1],
}
/** A change has to earn this much, so noise does not move the numbers. */
const WORTH_CHANGING = 0.003
const PASSES = 2
const FOLDS = 4
const STRONG_PRECISION = 0.95
/**
 * Missing the right item means it never goes home, while a wrong "Possible match" costs a look, so a
 * correct pair counts twice. The first plan was 1 (F1). On these calibration families it hid 16% of
 * the right items, so it was changed before the held-out families were scored.
 */
const BETA = 2
/** Where the search starts: the numbers picked by hand before this data existed. */
const PROVISIONAL = {
  "scale.text.0": 0.4,
  "scale.text.1": 0.85,
  "weights.item": 0.3,
  "weights.color": 0.2,
  "weights.material": 0.07,
  "weights.feature": 0.08,
  wording_bonus: 0.1,
  "conflict.item": 0.5,
  "conflict.color": 0.45,
  "conflict.material": 0.85,
  cutoff: 0.5,
  strong: 0.75,
}

const read = (ranker, path) => path.split(".").reduce((value, key) => value[key], ranker)
function change(ranker, path, value) {
  const copy = structuredClone(ranker)
  const keys = path.split(".")
  const last = keys.pop()
  keys.reduce((target, key) => target[key], copy)[last] = value
  return copy
}

const reciprocalRank = (queries) => evaluate(suggestions(queries)).mrr.value
/** Half ranking order, half how well right and wrong pairs separate. Needs no cutoff. */
export const quality = (queries) => (reciprocalRank(queries) + averagePrecision(allPairs(queries))) / 2

async function search(score, start, keep) {
  let best = { ranker: start, quality: quality((await score(start)).filter(keep)) }
  for (let pass = 0; pass < PASSES; pass++) {
    const before = best.ranker
    for (const [path, values] of Object.entries(trials)) {
      const options = []
      for (const value of values) {
        if (value === read(best.ranker, path)) continue
        const ranker = change(best.ranker, path, value)
        options.push({ ranker, quality: quality((await score(ranker)).filter(keep)) })
      }
      options.sort((first, second) => second.quality - first.quality)
      if (options[0].quality >= best.quality + WORTH_CHANGING) best = options[0]
    }
    if (best.ranker === before) break
  }
  return best
}

const { found, lost } = splitReports(await loadDataset(), "calibration")
const evaluation = await openEvaluation({ found: await withVectors(found), lost: await withVectors(lost) })
try {
  const provisional = Object.entries(PROVISIONAL).reduce(
    (ranker, [path, value]) => change(ranker, path, value),
    await evaluation.ranker()
  )
  const embeddings = await evaluation.embeddings()
  const v2 = await evaluation.combinedV2()
  await evaluation.prepareV3()
  const cache = new Map()
  const score = async (ranker) => {
    const key = JSON.stringify(ranker)
    if (!cache.has(key)) cache.set(key, await evaluation.combinedV3(ranker))
    return cache.get(key)
  }

  // Repeats the whole choice without one quarter of the families, then measures on that quarter.
  const families = [...new Set(lost.map(({ family }) => family))]
  const checks = { provisional: [], tuned: [] }
  for (let fold = 0; fold < FOLDS; fold++) {
    const outside = new Set(families.filter((_, index) => index % FOLDS === fold))
    const inside = (query) => !outside.has(query.family)
    const tuned = await search(score, provisional, inside)
    for (const [name, ranker] of [["provisional", provisional], ["tuned", tuned.ranker]]) {
      const queries = await score(ranker)
      const { cutoff } = bestCutoff(allPairs(queries.filter(inside)), BETA)
      const unseen = queries.filter((query) => !inside(query))
      checks[name].push({ quality: quality(unseen), cutoff, queries: suggestions(unseen, cutoff) })
    }
    console.error("Fold " + (fold + 1) + " done, " + cache.size + " settings scored")
  }

  const tuned = await search(score, provisional, () => true)
  const queries = await score(tuned.ranker)
  const pairs = allPairs(queries)
  const chosen = { ...bestCutoff(pairs, BETA), ...strongThreshold(pairs, STRONG_PRECISION) }
  // Two decimals are all this much data can support. Strong is rounded up, to stay precise.
  const ranker = {
    ...tuned.ranker,
    cutoff: Math.round(chosen.cutoff * 100) / 100,
    strong: Math.ceil(chosen.strong * 100) / 100,
  }
  const settled = await score(ranker)
  const curve = Array.from({ length: 11 }, (_, index) => {
    const cutoff = Math.round((0.4 + index * 0.05) * 100) / 100
    const { hitAt1, hitAt5, falseRate, wrongShown } = evaluate(suggestions(settled, cutoff))
    return { cutoff, hitAt1: hitAt1.value, hitAt5: hitAt5.value, falseRate: falseRate.value, wrongShown: wrongShown.value }
  })
  const summary = (list) => ({
    quality: list.map((fold) => fold.quality),
    cutoffs: list.map((fold) => fold.cutoff),
    ...evaluate(list.flatMap((fold) => fold.queries)),
  })
  const result = {
    settingsScored: cache.size,
    provisional: { ranker: provisional, quality: quality(await score(provisional)) },
    chosen,
    ranker,
    quality: tuned.quality,
    atCutoff: evaluate(suggestions(settled, ranker.cutoff)),
    curve,
    crossCheck: { provisional: summary(checks.provisional), tuned: summary(checks.tuned) },
    cutoffs: {
      embeddings: bestCutoff(allPairs(embeddings), BETA),
      combinedV2: bestCutoff(allPairs(v2), BETA),
    },
  }
  await writeFile(new URL("calibration.json", import.meta.url), JSON.stringify(result, null, 2) + "\n")
  console.log(JSON.stringify(result, null, 1))
} finally {
  await evaluation.close()
}
