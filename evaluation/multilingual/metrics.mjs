import { sha256 } from "./dataset.mjs"

/** The app shows at most this many suggestions for a report. */
const SHOWN = 5
const RESAMPLES = 2000

const mean = (values) => values.reduce((sum, value) => sum + value, 0) / values.length

/** A query is {family, language, answer, shown}: `shown` holds the suggested listings, best first. */
const measures = {
  hitAt1: (queries) => mean(queries.map(({ answer, shown }) => Number(shown[0] === answer))),
  hitAt5: (queries) => mean(queries.map(({ answer, shown }) => Number(shown.slice(0, SHOWN).includes(answer)))),
  mrr: (queries) =>
    mean(queries.map(({ answer, shown }) => 1 / (shown.slice(0, SHOWN).indexOf(answer) + 1 || Infinity))),
  falseRate: (queries) => mean(queries.map(({ shown }) => Number(shown.length > 0))),
  wrongShown: (queries) =>
    mean(queries.map(({ answer, shown }) => shown.slice(0, SHOWN).filter((key) => key !== answer).length)),
}

/** Which queries a measure is about: those with an answer, those without, or all of them. */
const about = {
  hitAt1: (query) => query.answer !== null,
  hitAt5: (query) => query.answer !== null,
  mrr: (query) => query.answer !== null,
  falseRate: (query) => query.answer === null,
  wrongShown: () => true,
}

function generator(seed) {
  let state = parseInt(sha256(seed).slice(0, 8), 16)
  return () => {
    state = (state + 0x6d2b79f5) | 0
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state)
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296
  }
}

const round = (value) => Math.round(value * 10_000) / 10_000

/**
 * 95% interval from redrawing whole families: the queries of one family share listings, so
 * treating each query as independent would make the interval look narrower than it is.
 */
function interval(queries, statistic) {
  const families = [...Map.groupBy(queries, ({ family }) => family).values()]
  const random = generator("bootstrap")
  const values = []
  while (values.length < RESAMPLES) {
    const drawn = families.flatMap(() => families[Math.floor(random() * families.length)])
    const value = statistic(drawn)
    if (Number.isFinite(value)) values.push(value)
  }
  values.sort((first, second) => first - second)
  return [values[Math.floor(RESAMPLES * 0.025)], values[Math.ceil(RESAMPLES * 0.975) - 1]].map(round)
}

export function evaluate(queries) {
  return Object.fromEntries(
    Object.entries(measures).map(([name, measure]) => {
      const relevant = queries.filter(about[name])
      const value = measure(relevant)
      return [
        name,
        {
          value: round(value),
          // MRR and wrongShown are averages, so they have no count of successes.
          ...(["mrr", "wrongShown"].includes(name) ? {} : { count: Math.round(value * relevant.length) }),
          of: relevant.length,
          interval: interval(relevant, measure),
        },
      ]
    })
  )
}

/** How much `second` improves on `first`, query by query. Both list the same queries in the same order. */
export function compare(first, second) {
  const pairs = first.map((query, index) => ({ ...query, other: second[index].shown }))
  return Object.fromEntries(
    Object.entries(measures).map(([name, measure]) => {
      const relevant = pairs.filter(about[name])
      const difference = (rows) =>
        measure(rows.map((row) => ({ ...row, shown: row.other }))) - measure(rows)
      return [name, { value: round(difference(relevant)), interval: interval(relevant, difference) }]
    })
  )
}

/** Mean of the precision at every correct pair, over all query-listing pairs. Needs no cutoff. */
export function averagePrecision(pairs) {
  const sorted = [...pairs].sort((a, b) => b.evidence - a.evidence || Number(a.correct) - Number(b.correct))
  let correct = 0
  let total = 0
  sorted.forEach((pair, index) => {
    if (pair.correct) total += ++correct / (index + 1)
  })
  return total / correct
}

const thresholds = (pairs, key) => [...new Set(pairs.map((pair) => pair[key]))].sort((a, b) => b - a)

/**
 * The evidence cutoff with the best F-score over pairs, placed halfway to the next score below it.
 * `beta` says how many times as much finding a correct pair counts as avoiding a wrong one.
 */
export function bestCutoff(pairs, beta) {
  const total = pairs.filter(({ correct }) => correct).length
  const levels = thresholds(pairs, "evidence")
  let best = { fScore: -1 }
  levels.forEach((level, index) => {
    const kept = pairs.filter(({ evidence }) => evidence >= level)
    const right = kept.filter(({ correct }) => correct).length
    const fScore = ((1 + beta ** 2) * right) / (kept.length + beta ** 2 * total)
    if (fScore > best.fScore) best = { fScore, cutoff: (level + (levels[index + 1] ?? level)) / 2 }
  })
  return best
}

/** The lowest score from which on at least `precision` of the pairs are correct. */
export function strongThreshold(pairs, precision) {
  const levels = thresholds(pairs, "score")
  let found = null
  for (const level of levels) {
    const kept = pairs.filter(({ score }) => score >= level)
    const right = kept.filter(({ correct }) => correct).length
    if (right / kept.length >= precision) found = { strong: level, pairs: kept.length, correct: right }
  }
  return found
}
