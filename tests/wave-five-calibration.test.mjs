import assert from "node:assert/strict"
import test from "node:test"
import { chooseCutoff, evaluateRanking } from "../evaluation/ranking.mjs"

test("cutoff keeps the stricter F0.5 decision set and leaves a margin above excluded examples", () => {
  const rows = [
    [0.96, true],
    [0.94, false],
    [0.93, true],
    [0.9, false],
    [0.89, false],
    [0.88, false],
    [0.87, false],
    [0.6, true],
    [0.5, true],
  ].map(([score, correct]) => ({ score, correct }))
  assert.deepEqual(chooseCutoff(rows), { cutoff: 0.940001, f05: 0.625 })
})

test("evaluation uses both modalities without including the backpack smoke pair in validation", async () => {
  let photos = 0
  let texts = 0
  const result = await evaluateRanking(async (input) => {
    if ("body" in input) {
      assert.equal(input.body.toString("ascii", 8, 12), "WEBP")
      photos++
    } else {
      assert.match(input.text, /bottle|bag|umbrella/)
      texts++
    }
    return [1, ...Array(511).fill(0)]
  })
  assert.equal(photos, 17)
  assert.ok(texts > 0)
  for (const scenario of Object.values(result.validation)) {
    assert.equal(scenario.pairedQueries, 6)
    assert.equal(scenario.noMatchQueries, 3)
    assert.ok(scenario.queries.every(({ id }) => id !== "smoke-backpack"))
  }
  assert.ok(
    result.validation.photo.queries[0].candidates[0].score >
      result.validation.textOnly.queries[0].candidates[0].score
  )
  assert.ok(result.backpack.photo.score > result.backpack.textOnly.score)
  assert.ok(result.backpack.photo.evidenceScore < 1)
  assert.ok(
    result.backpack.photo.evidenceScore > result.backpack.textOnly.evidenceScore
  )
})
