import assert from "node:assert/strict"
import test from "node:test"
import {
  matchConfidence,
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
        gptModel: "mock",
        photo: null,
        textCached: false,
        imageCached: false,
        attributesCached: false,
      }),
      checkpoint: async () => true,
      finish: async (_job, error) => assert.equal(error, undefined),
    },
    {
      text: async (_version, text) => {
        assert.equal(text, scrubbed)
        return [1]
      },
      attributes: async (_model, approved) => {
        assert.deepEqual(approved.items, ["wallet"])
        assert.deepEqual(approved.colors, ["black"])
        assert.deepEqual(approved.materials, ["leather"])
        return null
      },
    }
  )
})

test("confidence and explanations come from the frozen band and stored factors", () => {
  assert.equal(STRONG_MATCH_THRESHOLD, 0.649771)
  assert.equal(
    matchConfidence(STRONG_MATCH_THRESHOLD - 0.000001),
    "Possible match"
  )
  assert.equal(matchConfidence(STRONG_MATCH_THRESHOLD), "Strong match")
  assert.deepEqual(
    strongestMatchFactors({
      lexical: { value: 0.5, weight: 0.4 },
      color: { value: 1, weight: 0.1 },
      location: { value: 0.5, weight: 0.1 },
      time: { value: 0.9, weight: 0.1, found_after: true },
      material: { value: 0, weight: 0.1 },
    }).map(({ label }) => label),
    ["Similar wording", "Same colour", "Found after it was lost", "Nearby zone"]
  )
  assert.equal(
    strongestMatchFactors({
      time: { value: 0.98, weight: 0.05, found_after: false },
    })[0].label,
    "Close event times"
  )
})
