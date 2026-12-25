import assert from "node:assert/strict"
import test from "node:test"

import { createTranslator } from "../lib/i18n/messages.ts"
import { claimSummary } from "../lib/ownership/summary.ts"

const answer = (verdict, question = "What colour is the lining?", bits = verdict === "hidden" || verdict === "prior" ? 3 : 0) =>
  ({ id: question, question, answer: "x", expected: "SECRET", verdict, bits })
const summary = (answers, more = {}) => claimSummary({
  assessment: { version: "ownership-v1", band: "mixed", bits: 1, attempt: 1, answers, statement: { publicTerms: [], newTerms: [], ...more.statement } },
  signals: [], hasStatement: false, lostFirst: null, ...more,
})
const keys = (...args) => summary(...args).map(({ key }) => key)
const rivals = { kind: "competing_claims", count: 1 }

test("the example of the design: what fits, what differs, who else claims it", () => {
  const lines = summary([answer("hidden"), answer("prior"), answer("wrong")], { signals: [rivals] })
  assert.deepEqual(lines, [
    { key: "provedSome", values: { count: 2, total: 3 } },
    { key: "differentOne", values: { question: "What colour is the lining?" } },
    { key: "rivals", values: { count: 1 } },
  ])
  const { t } = createTranslator("en")
  assert.equal(t("reviewing.summary.provedSome", lines[0].values), "2 of 3 secret answers are right and were never shown in the app.")
  assert.equal(t("reviewing.summary.rivals", lines[2].values), "Someone else claims this item too.")
})

test("two to four lines, the most telling ones first", () => {
  assert.deepEqual(keys([answer("hidden"), answer("hidden")]), ["provedAll", "noLost"])
  assert.deepEqual(keys([answer("hidden")], { lostFirst: false }), ["provedAll", "lostLater"])
  assert.deepEqual(keys([answer("hidden")], { lostFirst: true }), ["provedAll", "lostFirst"])
  assert.deepEqual(keys([answer("unsure"), answer("unsure")]), ["notSure", "noLost"])
  assert.deepEqual(keys([answer("wrong"), answer("wrong"), answer("compare"), answer("compare")]), ["different", "compare"])
  assert.deepEqual(keys([answer("hidden"), answer("wrong"), answer("compare"), answer("unsure")], { signals: [rivals], lostFirst: true }),
    ["provedSome", "differentOne", "compareOne", "rivals"])
  // Easy to guess and written in the listing are one line, and nothing is said twice about staff.
  assert.deepEqual(summary([answer("hidden", "Zip?", 0.85), answer("public")])[0], { key: "weakRight", values: { count: 2 } })
  assert.deepEqual(keys([answer("public")], { signals: [{ kind: "may_know_details" }] }), ["mayKnow", "noLost"])
})

test("without questions it looks at their own words, and it copes with missing answers", () => {
  assert.deepEqual(keys([], { hasStatement: true, statement: { newTerms: ["torn"] } }), ["newWords", "noLost"])
  assert.deepEqual(keys([], { hasStatement: true, signals: [rivals] }), ["onlyPublic", "rivals"])
  assert.deepEqual(claimSummary({ assessment: null, signals: [], hasStatement: true, lostFirst: true }), [{ key: "lostFirst" }])
})

test("every line exists in every language and never repeats an answer", () => {
  const all = ["provedAll", "provedSome", "different", "differentOne", "compare", "compareOne", "weakRight", "rivals", "mayKnow",
    "lostFirst", "lostLater", "noLost", "newWords", "onlyPublic", "notSure"]
  for (const locale of ["en", "si", "ta"]) {
    const { t } = createTranslator(locale)
    for (const key of all)
      for (const count of [1, 3]) {
        const text = t("reviewing.summary." + key, { count, total: 4, question: "Q?" })
        assert.ok(text && !text.includes("reviewing.") && !/[{}]/.test(text), locale + " " + key)
      }
  }
  assert.doesNotMatch(JSON.stringify(summary([answer("wrong"), answer("compare"), answer("hidden")])), /SECRET/)
})
