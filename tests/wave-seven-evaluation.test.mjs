import test from "node:test"
import assert from "node:assert/strict"
import { readFile } from "node:fs/promises"
import {
  assertItemSplits,
  renderView,
  imageControl,
  textControl,
} from "../evaluation/wave7-inputs.mjs"
import { runHeldout, summarize } from "../evaluation/wave7-heldout.mjs"
import { runLatency, percentile } from "../evaluation/wave7-latency.mjs"

test("physical groups cannot cross splits; encoders see different views and no ID", async () => {
  const { items } = JSON.parse(
    await readFile(new URL("../evaluation/keyword-items.json", import.meta.url))
  )
  assertItemSplits(items)
  assert.throws(
    () => assertItemSplits([...items, { ...items[0], split: "test" }]),
    /Repeated physical item/
  )
  const shape = ["bottle", "#45494f", 16, 25, 8]
  const lost = await renderView(shape, "lost"),
    found = await renderView(shape, "found")
  assert.notDeepEqual(lost, found)
  assert.notDeepEqual(await imageControl(lost), await imageControl(found))
  assert.equal(textControl("bag canvas bag").length, 512)
  assert.deepEqual(textControl("bag canvas bag"), textControl("canvas bag bag"))
})

test("MRR counts missed queries as zero; no-match false suggestions use their own denominator", () => {
  const q = [
    { id: "a", paired: true, candidates: ["b", "a"] },
    { id: "c", paired: true, candidates: [] },
    { id: "z", paired: false, candidates: ["b"] },
  ]
  assert.deepEqual(summarize(q), {
    paired: 2,
    noMatch: 1,
    hitsAt5: 1,
    hitAt5: 0.5,
    mrr: 0.25,
    falseQueries: 1,
    falseSuggestionRate: 1,
  })
  assert.equal(percentile([1000, 2, 9, 12, 87], 0.95), 1000)
})

test("held-out production SQL search, source-photo removal and held-out group isolation", async () => {
  const result = await runHeldout()
  assert.equal(result.model, null)
  assert.equal(result.providerOutageKeywordChecks, 9)
  assert.equal(result.ranker, "combined-v2")
  assert.equal(result.productionCombinedCutoff, 0.46815)
  assert.ok(Object.values(result.cutoffs).every((n) => n > 0 && n <= 1))
  const keys = [
    "bt07",
    "bt08",
    "bt09",
    "bg07",
    "bg08",
    "bg09",
    "um07",
    "um08",
    "um09",
  ].sort()
  for (const mode of Object.values(result.results)) {
    assert.deepEqual(mode.queries.map((q) => q.id).sort(), keys)
    assert.equal(mode.paired, 6)
    assert.equal(mode.noMatch, 3)
    assert.ok(
      mode.queries.every((q) => q.candidates.every((id) => keys.includes(id)))
    )
  }
  assert.equal(result.results.keyword.hitsAt5, 5)
  assert.notEqual(
    result.results.noQueryPhoto.hitsAt5,
    0,
    "Text remains available after photo deletion"
  )
  assert.ok(
    result.results.noQueryPhotoImageOnly.queries.every(
      (q) => !q.candidates.length
    )
  )
})

test("local benchmark times complete ordered SQL responses at increasing sizes", async () => {
  const report = await runLatency({ sizes: [24, 36], runs: 2, warmups: 1 })
  assert.deepEqual(
    report.observations.map((s) => s.reports),
    [24, 36]
  )
  for (const s of report.observations) {
    assert.equal(s.samplesMs.length, 2)
    assert.ok(s.p50Ms > 0 && s.p95Ms >= s.p50Ms)
    assert.equal(s.oppositeKind[0], s.reports / 2)
  }
})
