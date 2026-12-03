import assert from "node:assert/strict"
import { randomBytes } from "node:crypto"
import test from "node:test"

test("claim evidence is randomized, versioned and authenticated", async () => {
  const { sealEvidence, openEvidence } = await import("../lib/claims/crypto.ts")
  const key1 = randomBytes(32).toString("base64url")
  const key2 = randomBytes(32).toString("base64url")
  const original = JSON.stringify({ 1: key1 })
  const rotated = JSON.stringify({ 1: key1, 2: key2 })
  const evidence = "Blue initials and a faded label."
  const first = sealEvidence(evidence, original)
  const second = sealEvidence(evidence, original)
  assert.equal(first.keyVersion, 1)
  assert.equal(first.nonce.length, 12)
  assert.notDeepEqual(first.nonce, second.nonce)
  assert.notDeepEqual(first.ciphertext, second.ciphertext)
  assert.equal(first.ciphertext.includes(evidence), false)
  assert.equal(openEvidence(first, rotated), evidence)
  assert.equal(sealEvidence(evidence, rotated).keyVersion, 2)
  assert.throws(() => openEvidence(first, JSON.stringify({ 2: key2 })))
  assert.throws(() => openEvidence(first, JSON.stringify({ 1: key2 })))
  assert.throws(() => sealEvidence(evidence, '{"1":"bad"}'))
  first.ciphertext[0] ^= 1
  assert.throws(() => openEvidence(first, original))
})
