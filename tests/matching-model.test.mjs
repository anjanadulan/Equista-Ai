import assert from "node:assert/strict"
import test from "node:test"
import {
  matchConfidence,
  matchConflicts,
  strongestMatchFactors,
  STRONG_MATCH_THRESHOLD,
} from "../lib/matching/model.ts"
import { scrubbedMatchingText } from "../lib/matching/text.ts"
import { consume } from "../workers/matching/processing.ts"

test("embedding text retains item details and removes contact and ID-like tokens", async () => {
  const title = "Black leather wallet, cracked zip — student ID: SE-261-002"
  const summary =
    "Bent clasp. Mail someone+test@example.lk or visit HTTP://example.com/card/1 and campus.lk/claim. " +
    "Phones +94 77 123 4567, (011) 234 5678, 0094-71-555-4444, 077.123.4567 and 123456789. " +
    "COHNDSE261F-002 STAFF-2451 Employee no. EM/4831 and ＩＤ１２３４５６."
  const scrubbed = scrubbedMatchingText(title, summary)
  for (const sensitive of [
    "@",
    "example",
    "campus.lk",
    "261",
    "123",
    "234",
    "555",
    "2451",
    "4831",
    "１２３",
  ]) {
    assert.ok(!scrubbed.includes(sensitive), sensitive)
  }
  assert.match(scrubbed, /Black leather wallet, cracked zip/)
  assert.match(scrubbed, /Bent clasp/)
  assert.equal(
    scrubbedMatchingText("Phone case", "USB-C port; 13 inch"),
    "Phone case USB-C port; 13 inch"
  )

  await consume(
    { jobId: "job", token: "token" },
    {
      claim: async () => ({
        title,
        summary,
        category: "bags",
        embeddingVersion: "v2",
        photo: null,
        textCached: false,
        imageCached: false,
        attributesCached: false,
      }),
      checkpoint: async (_job, stage, value) => {
        if (stage === "attributes") {
          assert.deepEqual(value.items, ["wallet"])
          assert.deepEqual(value.colors, ["black"])
          assert.deepEqual(value.materials, ["leather"])
          assert.deepEqual(value.features, ["crack", "zip"])
        }
        return true
      },
      finish: async (_job, error) => assert.equal(error, undefined),
    },
    {
      text: async (_version, text) => {
        assert.equal(text, scrubbed)
        return [1]
      },
    }
  )
})

test("a match shows a band and plain reasons, never a number", () => {
  // evaluation/wave7-* checks its recorded combined-v2 results against this value.
  assert.equal(STRONG_MATCH_THRESHOLD, 0.649771)
  assert.equal(matchConfidence(1), "Strong match")
  assert.equal(matchConfidence(0), "Possible match")
  const factors = {
    text: { value: 0.2, weight: 0.35 },
    lexical: { value: 0.5, weight: 0.4 },
    color: { value: 1, weight: 0.1 },
    item: { value: 0.3, weight: 0.3 },
    location: { value: 0.5, weight: 0.1 },
    time: { value: 0.9, weight: 0.1, found_after: true },
    material: { value: 0, weight: 0.1, conflict: true },
  }
  const reasons = strongestMatchFactors(factors)
  assert.deepEqual(reasons.map(({ label }) => label), [
    "Similar wording",
    "Same colour",
    "Found after it was lost",
    "Similar item type",
    "Nearby zone",
  ])
  assert.ok(reasons.every((reason) => Object.keys(reason).join() === "factor,label"))
  assert.deepEqual(matchConflicts(factors), [{ factor: "material", label: "Different material" }])
  const [closeTime] = strongestMatchFactors({ time: { value: 0.98, weight: 0.05, found_after: false } })
  assert.equal(closeTime.label, "Close event times")
  const early = { time: { value: 0, weight: 0.05, found_after: false, conflict: true } }
  assert.deepEqual(strongestMatchFactors(early), [])
  assert.equal(matchConflicts(early)[0].label, "Found before it was lost")
  assert.deepEqual(matchConflicts({}), [])
})
