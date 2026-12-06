import assert from "node:assert/strict"
import test from "node:test"
import sharp from "sharp"
import { embedSearchPhoto, photoSearchFallback } from "../lib/photo-search/embedding.ts"
import { JINA_EMBEDDING_MODEL } from "../lib/matching/model.ts"

test("photo search strips metadata and only sends normalized bytes to Jina", async () => {
  const photo = await sharp({ create: { width: 2400, height: 1200, channels: 3, background: "red" } })
    .withMetadata().jpeg().toBuffer()
  assert.ok((await sharp(photo).metadata()).exif)
  const vector = [1, ...Array(511).fill(0)]
  let calls = 0
  const result = await embedSearchPhoto(new File([photo], "private.jpg", { type: "image/jpeg" }), "stub", async (url, options) => {
    calls++
    assert.equal(url, "https://api.jina.ai/v1/embeddings")
    const request = JSON.parse(options.body)
    assert.equal(request.model, JINA_EMBEDDING_MODEL)
    assert.deepEqual(Object.keys(request.input[0]), ["image"])
    const metadata = await sharp(Buffer.from(request.input[0].image, "base64")).metadata()
    assert.equal(metadata.width, 2048)
    assert.equal(metadata.format, "webp")
    assert.equal(metadata.exif, undefined)
    assert.equal(metadata.icc, undefined)
    return Response.json({ model: JINA_EMBEDDING_MODEL, data: [{ index: 0, embedding: vector }] })
  })
  assert.equal(calls, 1)
  assert.deepEqual(result, { vector })
})

test("missing API key falls back without calling Jina", async () => {
  assert.deepEqual(await embedSearchPhoto(new File([], "photo.jpg"), undefined, async () => {
    assert.fail("Unexpected provider call")
  }), { error: photoSearchFallback })
})
