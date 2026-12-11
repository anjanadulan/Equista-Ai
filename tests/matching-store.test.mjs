import assert from "node:assert/strict"
import test from "node:test"

import { createJobStore, privateBlobOrigin } from "../workers/matching/store.ts"

test("private blob origin prefers the explicit value", () => {
  assert.equal(privateBlobOrigin("https://x.private.blob.vercel-storage.com", "vercel_blob_rw_Abc123_s"), "https://x.private.blob.vercel-storage.com")
})

test("private blob origin is derived from the read/write token", () => {
  assert.equal(privateBlobOrigin(undefined, "vercel_blob_rw_AbC123_secretpart"), "https://abc123.private.blob.vercel-storage.com")
  assert.equal(privateBlobOrigin(undefined, "not-a-token"), undefined)
  assert.equal(privateBlobOrigin(), undefined)
})

test("job store maps reserve and claim rows and guards checkpoints", async () => {
  const calls = []
  const sql = async (strings, ...values) => {
    const text = strings.join("?")
    calls.push({ text, values })
    if (text.includes("reserve_matching_jobs")) return [{ jobId: "j1", token: "t1" }]
    if (text.includes("claim_matching_job"))
      return [{ title: "Bottle", summary: "Blue", category: "bottles", model_version: "v", gpt_model: "g", photo_key: null, photo_size: null, text_cached: true, image_cached: false, attributes_cached: false }]
    if (text.includes("checkpoint_matching_job")) return [{ saved: false }]
    return [{}]
  }
  const store = createJobStore(sql)
  assert.deepEqual(await store.reserve(), [{ jobId: "j1", token: "t1" }])
  const job = await store.claim({ jobId: "j1", token: "t1" })
  assert.equal(job.photo, null)
  assert.equal(job.textCached, true)
  assert.equal(await store.checkpoint({ jobId: "j1", token: "t1" }, "text", [1]), false)
  assert.deepEqual(calls.at(-1).values, ["j1", "t1", "text", "[1]"])
})
