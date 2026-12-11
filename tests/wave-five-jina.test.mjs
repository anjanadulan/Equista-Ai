import assert from "node:assert/strict"
import { randomUUID } from "node:crypto"
import test from "node:test"
import {
  approvedImageEmbedding,
  jinaEmbedding,
} from "../workers/matching/providers.ts"
import { JINA_EMBEDDING_VERSION } from "../lib/matching/model.ts"
import { parseReportInput } from "../lib/reports/validation.ts"

const vector = [1, ...Array(511).fill(0)]
const reply = () =>
  Response.json({
    model: "jina-embeddings-v5-omni-nano",
    data: [{ embedding: vector, index: 0 }],
  })

test("a previously loaded CLIP checkbox cannot opt an existing photo into Jina", () => {
  const form = new FormData()
  for (const [key, value] of Object.entries({
    id: randomUUID(),
    kind: "Lost",
    title: "Black backpack",
    summary: "Black bag",
    categoryId: randomUUID(),
    zoneId: randomUUID(),
    eventAt: "2026-11-01T08:00",
    photoApprovalPresent: "1",
    photoApproval: "1",
  }))
    form.set(key, value)
  const now = new Date("2026-11-01T10:00:00Z")
  assert.equal(parseReportInput(form, now).value.photoMatchingApproved, false)
  form.set("photoApproval", JINA_EMBEDDING_VERSION)
  assert.equal(parseReportInput(form, now).value.photoMatchingApproved, true)
})

test("Jina requests use the same versioned symmetric embedding task for text and images", async () => {
  const calls = []
  const request = async (url, init) => {
    assert.equal(String(url), "https://api.jina.ai/v1/embeddings")
    assert.equal(init.redirect, "error")
    assert.equal(init.headers.Authorization, "Bearer jina-test")
    const body = JSON.parse(init.body)
    assert.equal(body.task, "text-matching")
    assert.equal(body.dimensions, 512)
    assert.equal(body.normalized, true)
    calls.push(body.input)
    return reply()
  }
  assert.deepEqual(
    await jinaEmbedding(
      "jina-test",
      JINA_EMBEDDING_VERSION,
      { text: "blue bag" },
      request
    ),
    vector
  )
  assert.deepEqual(
    await jinaEmbedding(
      "jina-test",
      JINA_EMBEDDING_VERSION,
      { body: Uint8Array.of(1, 2, 3) },
      request
    ),
    vector
  )
  assert.deepEqual(calls, [[{ text: "blue bag" }], [{ image: "AQID" }]])
  await assert.rejects(
    jinaEmbedding("jina-test", "old", { text: "blue bag" }, request),
    { code: "jina_config" }
  )
})

test("revoked Jina consent stops a private photo from leaving the Worker", async () => {
  const photo = { key: `reports/${randomUUID()}/${randomUUID()}.webp`, size: 3 }
  let allowed = true
  const outcome = await approvedImageEmbedding(
    {
      blobOrigin: "https://equista-store.private.blob.vercel-storage.com",
      blobToken: "blob-test",
      jinaKey: "jina-test",
    },
    JINA_EMBEDDING_VERSION,
    photo,
    async () => allowed,
    async (url, init) => {
      assert.equal(new URL(url).pathname, "/" + photo.key)
      assert.equal(init.headers.Authorization, "Bearer blob-test")
      allowed = false
      return new Response(Uint8Array.of(1, 2, 3))
    }
  )
  assert.equal(outcome, null)
})

test("approved photos reach Jina as bytes without Blob URLs or credentials", async () => {
  const photo = { key: `reports/${randomUUID()}/${randomUUID()}.webp`, size: 3 }
  const calls = []
  const result = await approvedImageEmbedding(
    {
      blobOrigin: "https://equista-store.private.blob.vercel-storage.com",
      blobToken: "blob-test",
      jinaKey: "jina-test",
    },
    JINA_EMBEDDING_VERSION,
    photo,
    async () => true,
    async (url, init) => {
      const target = new URL(url)
      calls.push(target.hostname)
      if (target.hostname === "equista-store.private.blob.vercel-storage.com")
        return new Response(Uint8Array.of(1, 2, 3))
      assert.equal(init.headers.Authorization, "Bearer jina-test")
      assert.deepEqual(JSON.parse(init.body).input, [{ image: "AQID" }])
      return reply()
    }
  )
  assert.deepEqual(result, vector)
  assert.deepEqual(calls, [
    "equista-store.private.blob.vercel-storage.com",
    "api.jina.ai",
  ])
})
