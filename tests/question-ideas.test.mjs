import assert from "node:assert/strict"
import { readFile } from "node:fs/promises"
import test from "node:test"

import { isYesNo, questionGivesAway } from "../lib/ownership/compare.ts"
import { ideasFor } from "../lib/ownership/ideas.ts"

const languages = ["en", "si", "ta"]
const messages = await Promise.all(languages.map(async (language) =>
  JSON.parse(await readFile(new URL(`../lib/i18n/messages/${language}.json`, import.meta.url), "utf8")).secretQuestions.ideas
))
const names = (...texts) => ideasFor(...texts).map(({ name }) => name)

test("ideas suit the item, then its category, and everything else gets general ones", () => {
  assert.deepEqual(names("Purple pencil case", "Stationery"), ["inside", "lining", "number"])
  assert.deepEqual(names("Blue thing", "Bottles"), ["base", "mark", "lid"])
  assert.deepEqual(names("කළු කුඩය", "Electronics"), names("Black umbrella", "Bags"))
  assert.deepEqual(names("Something I found", "Keys and cards"), ["keyRing", "keyCount", "keyMark"])
  for (const texts of [["Campus item", "Campus item"], ["", ""], ["Thing", "Electronics"]])
    assert.deepEqual(names(...texts), ["mark", "damage", "withIt"])
})

test("every idea exists in three languages, is no yes or no question and gives nothing away", () => {
  const all = [
    "bottle", "pencil case", "bag", "wallet", "umbrella", "laptop", "charger", "notebook", "glasses", "key", "hoodie", "ring",
  ].map((item) => ideasFor(item))
  const used = new Map()
  for (const ideas of all) {
    assert.equal(new Set(ideas.map(({ name }) => name)).size, 3)
    for (const { name, kind } of ideas) used.set(name, kind)
  }
  const samples = { text: "Panda", color: "Green", number: "3" }
  for (const [index, texts] of messages.entries()) {
    assert.deepEqual(Object.keys(texts).sort(), [...used.keys()].sort(), languages[index])
    for (const [name, kind] of used) {
      const detail = { id: "a", kind, question: texts[name], answers: [samples[kind]], options: [], source: "finder" }
      assert.match(texts[name], /\?$/)
      assert.ok(!/^(is|are|does|do|has|have|can)\b/i.test(texts[name]), texts[name])
      assert.equal(isYesNo(detail), false, texts[name])
      assert.equal(questionGivesAway(detail), false, texts[name])
    }
  }
})
