import assert from "node:assert/strict"
import { randomUUID } from "node:crypto"
import test from "node:test"
import {
  approveTerms,
  approvedImageEmbedding,
  extractAttributes,
  jinaEmbedding,
  ProviderError,
  validateEmbedding,
} from "../workers/matching/providers.ts"
import { JINA_EMBEDDING_VERSION } from "../lib/matching/model.ts"
import { consume, dispatch } from "../workers/matching/processing.ts"

const message = { jobId: randomUUID(), token: randomUUID() }
const vector = [1, ...Array(511).fill(0)]

test("provider payload contains only approved terms and rejects invented attributes", async () => {
  const terms = approveTerms(
    "Blue steel bottle owned by Alice",
    "Send to green-web@example.org, call +94771234567, serial RED481; round",
    "bottles"
  )
  const answer = {
    item: "bottle",
    colors: ["blue"],
    materials: ["steel"],
    shape: "round",
  }
  const run = (attributes) =>
    extractAttributes("secret", "gpt-test", terms, async (_url, init) => {
      const body = JSON.parse(init.body)
      assert.equal(body.store, false)
      assert.equal(body.text.format.strict, true)
      for (const value of [
        "alice",
        "@",
        "green",
        "red481",
        "9477",
        "owned",
        "send",
      ]) {
        assert.equal(body.input.toLowerCase().includes(value), false, value)
      }
      return Response.json({
        status: "completed",
        output: [
          {
            type: "message",
            content: [
              { type: "output_text", text: JSON.stringify(attributes) },
            ],
          },
        ],
      })
    })
  assert.deepEqual(await run(answer), answer)
  await assert.rejects(run({ ...answer, colors: ["pink"] }), {
    code: "gpt_response",
  })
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

test("duplicate delivery and GPT outage retain cached text without touching a missing photo", async () => {
  let claimed = false
  let cached = false
  let gptDown = true
  let embeds = 0
  const outcomes = []
  const store = {
    claim: async () => {
      if (claimed) return null
      claimed = true
      return {
        title: "Blue bottle",
        summary: "Metal bottle",
        category: "bottles",
        embeddingVersion: JINA_EMBEDDING_VERSION,
        gptModel: "gpt-test",
        photo: null,
        textCached: cached,
        imageCached: false,
        attributesCached: false,
      }
    },
    checkpoint: async (_job, stage) => {
      if (stage === "text") cached = true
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
    image: async () => assert.fail("A missing photo reached Jina"),
    attributes: async () => {
      if (gptDown) throw new ProviderError("gpt_unavailable", true)
      return {
        item: "bottle",
        colors: ["blue"],
        materials: ["metal"],
        shape: null,
      }
    },
  }
  await Promise.all([
    consume(message, store, providers),
    consume(message, store, providers),
  ])
  claimed = false
  gptDown = false
  await consume({ ...message, token: randomUUID() }, store, providers)
  assert.equal(embeds, 1)
  assert.deepEqual(outcomes, ["gpt_unavailable", "complete"])
})

test("losing the revision lease stops subsequent provider calls", async () => {
  const store = {
    claim: async () => ({
      title: "Bottle",
      summary: "Blue bottle",
      category: "bottles",
      embeddingVersion: JINA_EMBEDDING_VERSION,
      gptModel: "gpt-test",
      photo: { key: "photo", size: 10 },
    }),
    checkpoint: async () => false,
    finish: async () => assert.fail("A stale job finished"),
  }
  await consume(message, store, {
    text: async () => vector,
    image: async () => assert.fail("A stale job sent a photo"),
    attributes: async () => assert.fail("A stale job called GPT"),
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
