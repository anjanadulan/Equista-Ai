import assert from "node:assert/strict"
import { randomUUID } from "node:crypto"
import test from "node:test"
import {
  approvedImageEmbedding,
  jinaEmbedding,
  ProviderError,
  validateEmbedding,
} from "../workers/matching/providers.ts"
import { JINA_EMBEDDING_VERSION } from "../lib/matching/model.ts"
import { reportAttributes } from "../lib/matching/attributes.ts"
import { consume, dispatch } from "../workers/matching/processing.ts"

const message = { jobId: randomUUID(), token: randomUUID() }
const vector = [1, ...Array(511).fill(0)]

test("a provider vector must have the right size and length", () => {
  assert.deepEqual(validateEmbedding(vector), vector)
  assert.throws(() => validateEmbedding(Array(512).fill(0)), {
    code: "jina_response",
  })
  assert.throws(() => validateEmbedding([Infinity, ...vector.slice(1)]), {
    code: "jina_response",
  })
})

test("queue enqueue failure releases the persisted reservation for recovery", async () => {
  let reservation = message
  const delivered = []
  const store = {
    reserve: async () => (reservation ? [reservation] : []),
    release: async (job) => {
      reservation = job
    },
  }
  await dispatch(store, async () => {
    reservation = null
    throw Error("queue down")
  })
  assert.deepEqual(reservation, message)
  await dispatch(store, async (jobs) => {
    delivered.push(...jobs)
    reservation = null
  })
  assert.deepEqual(delivered, [message])
})

test("duplicate delivery and a photo outage retain cached text and local attributes", async () => {
  let claimed = false
  let cached = false
  let photoDown = true
  let embeds = 0
  const outcomes = []
  const attributes = []
  const store = {
    claim: async () => {
      if (claimed) return null
      claimed = true
      return {
        title: "Blue bottle",
        summary: "Metal bottle",
        category: "bottles",
        embeddingVersion: JINA_EMBEDDING_VERSION,
        photo: { key: "photo", size: 10 },
        textCached: cached,
        imageCached: false,
        attributesCached: false,
      }
    },
    checkpoint: async (_job, stage, value) => {
      if (stage === "text") cached = true
      if (stage === "attributes") attributes.push(value)
      return true
    },
    finish: async (_job, error) => {
      outcomes.push(error?.code ?? "complete")
    },
  }
  const providers = {
    text: async () => {
      embeds++
      return vector
    },
    image: async () => {
      if (photoDown) throw new ProviderError("blob_unavailable", true)
      return vector
    },
  }
  await Promise.all([
    consume(message, store, providers),
    consume(message, store, providers),
  ])
  claimed = false
  photoDown = false
  await consume({ ...message, token: randomUUID() }, store, providers)
  assert.equal(embeds, 1)
  assert.deepEqual(outcomes, ["blob_unavailable", "complete"])
  assert.deepEqual(attributes, [reportAttributes("Blue bottle", "Metal bottle")])
})

test("losing the revision lease stops subsequent provider calls", async () => {
  const store = {
    claim: async () => ({
      title: "Bottle",
      summary: "Blue bottle",
      category: "bottles",
      embeddingVersion: JINA_EMBEDDING_VERSION,
      photo: { key: "photo", size: 10 },
    }),
    checkpoint: async () => false,
    finish: async () => assert.fail("A stale job finished"),
  }
  await consume(message, store, {
    text: async () => vector,
    image: async () => assert.fail("A stale job sent a photo"),
  })
})

test("photo approval revoked during the private read stops the embedding request", async () => {
  const bytes = Uint8Array.of(1, 2, 3)
  const key = "reports/" + randomUUID() + "/" + randomUUID() + ".webp"
  let approved = true
  const result = await approvedImageEmbedding(
    {
      blobOrigin: "https://equista-store.private.blob.vercel-storage.com",
      blobToken: "blob",
      jinaKey: "jina-test",
    },
    JINA_EMBEDDING_VERSION,
    { key, size: bytes.length },
    async () => approved,
    async (url) => {
      assert.equal(new URL(url).pathname, "/" + key, "Jina must stay uncalled")
      approved = false
      return new Response(bytes)
    }
  )
  assert.equal(result, null)
})

test("a provider stream failure is retryable and malformed JSON is permanent", async () => {
  const invoke = (response) =>
    jinaEmbedding(
      "secret",
      JINA_EMBEDDING_VERSION,
      { text: "blue bottle" },
      async () => response
    )
  const stream = new ReadableStream({
    start(controller) {
      controller.error(new Error("connection lost"))
    },
  })
  await assert.rejects(invoke(new Response(stream)), {
    code: "jina_unavailable",
    retryable: true,
  })
  await assert.rejects(invoke(new Response("{")), {
    code: "jina_response",
    retryable: false,
  })
})
