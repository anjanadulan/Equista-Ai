import assert from "node:assert/strict"
import test from "node:test"
import sharp from "sharp"

import {
  autofillSaveOutcome,
  discardAutofill,
  mergeAutofill,
} from "../lib/autofill/model.ts"
import {
  DEFAULT_VISION_MODEL,
  suggestPhotoDetails,
} from "../lib/autofill/provider.ts"

const categories = [
  { id: "bottles", name: "Bottles" },
  { id: "bags", name: "Bags" },
]
const valid = {
  category: "Bottles",
  title: "Blue water bottle",
  summary: "Blue plastic bottle with a black cap.",
  colors: ["blue", "black"],
  materials: ["plastic"],
  contains_sensitive: false,
}
const config = { apiKey: "synthetic-api-key" }
const photo = new File(
  [
    await sharp({
      create: { width: 1024, height: 512, channels: 3, background: "blue" },
    })
      .withExif({ IFD0: { Artist: "synthetic private name" } })
      .jpeg()
      .toBuffer(),
  ],
  "synthetic-private-filename.jpg",
  { type: "image/jpeg" }
)

function respond(payload) {
  return Response.json({
    status: "completed",
    output: [
      {
        type: "message",
        content: [{ type: "output_text", text: JSON.stringify(payload) }],
      },
    ],
  })
}

test("only the normalised photo and fixed instructions/category schema reach OpenAI", async () => {
  assert.ok((await sharp(await photo.arrayBuffer()).metadata()).exif)
  const logs = []
  let requestCount = 0
  const result = await suggestPhotoDetails(
    photo,
    categories,
    config,
    async (url, options) => {
      requestCount++
      assert.equal(url, "https://api.openai.com/v1/responses")
      assert.equal(options.redirect, "error")
      const request = JSON.parse(options.body)
      assert.equal(request.model, DEFAULT_VISION_MODEL)
      assert.equal(request.store, false)
      assert.equal(request.text.format.strict, true)
      assert.deepEqual(request.text.format.schema.properties.category.enum, [
        null,
        "Bottles",
        "Bags",
      ])
      assert.equal(request.input.length, 1)
      assert.equal(request.input[0].content.length, 1)
      const image = request.input[0].content[0]
      assert.equal(image.type, "input_image")
      assert.match(image.image_url, /^data:image\/webp;base64,/)
      const meta = await sharp(
        Buffer.from(image.image_url.split(",")[1], "base64")
      ).metadata()
      assert.equal(meta.width, 768)
      assert.equal(meta.height, 384)
      assert.equal(meta.exif, undefined)
      assert.equal(meta.xmp, undefined)
      assert.equal(meta.icc, undefined)
      assert.doesNotMatch(
        options.body,
        /synthetic private name|synthetic-private-filename/
      )
      return respond(valid)
    },
    (event) => logs.push(event)
  )
  assert.equal(requestCount, 1)
  assert.deepEqual(result, {
    code: "suggested",
    suggestion: {
      categoryId: "bottles",
      title: valid.title,
      summary: valid.summary,
      colors: valid.colors,
      materials: valid.materials,
    },
  })
  assert.deepEqual(
    logs.map(({ outcome }) => outcome),
    ["suggested"]
  )
})

test("an unlisted category is rejected even if the provider ignores the schema", async () => {
  const result = await suggestPhotoDetails(
    photo,
    categories,
    config,
    async () => respond({ ...valid, category: "Unlisted" }),
    () => {}
  )
  assert.deepEqual(result, { code: "invalid_response" })
})

test("a sensitive result returns no public fields even when the provider populated them", async () => {
  const result = await suggestPhotoDetails(
    photo,
    categories,
    config,
    async () => respond({ ...valid, contains_sensitive: true }),
    () => {}
  )
  assert.deepEqual(result, { code: "sensitive" })
})

test("without a key the provider is bypassed", async () => {
  let called = false
  const result = await suggestPhotoDetails(
    photo,
    categories,
    {},
    async () => {
      called = true
      return respond(valid)
    },
    () => {}
  )
  assert.equal(called, false)
  assert.deepEqual(result, { code: "unconfigured" })
})

test("private text and provider errors never appear in logs", async () => {
  const logs = []
  const log = (event) => logs.push(event)
  const privateText = "synthetic Alice, alice@example.com"
  assert.deepEqual(
    await suggestPhotoDetails(
      photo,
      categories,
      config,
      async () => respond({ ...valid, summary: privateText }),
      log
    ),
    { code: "invalid_response" }
  )
  assert.deepEqual(
    await suggestPhotoDetails(
      photo,
      categories,
      config,
      async () => {
        throw new Error(privateText)
      },
      log
    ),
    { code: "provider_unavailable" }
  )
  assert.deepEqual(
    logs.map(({ outcome }) => outcome),
    ["invalid_response", "provider_unavailable"]
  )
  for (const event of logs) {
    assert.deepEqual(Object.keys(event).sort(), ["durationMs", "outcome"])
    assert.ok(Number.isInteger(event.durationMs) && event.durationMs >= 0)
  }
  assert.doesNotMatch(
    JSON.stringify(logs),
    /Alice|alice@example.com|synthetic-api-key/
  )
})

test("prefill preserves non-empty fields and private details", () => {
  const current = {
    title: "My bottle",
    summary: "",
    categoryId: "bags",
    details: "Private mark",
  }
  const suggestion = {
    title: valid.title,
    summary: valid.summary,
    categoryId: "bottles",
  }
  const { fields, applied } = mergeAutofill(current, suggestion)
  assert.deepEqual(fields, { ...current, summary: valid.summary })
  assert.deepEqual(applied, { summary: valid.summary })
  assert.equal(autofillSaveOutcome(fields, applied), "accepted-unchanged")
  const edited = { ...fields, summary: "A plastic bottle." }
  assert.equal(autofillSaveOutcome(edited, applied), "edited")
  assert.deepEqual(discardAutofill(fields, applied), current)
  assert.deepEqual(discardAutofill(edited, applied), edited)
})
