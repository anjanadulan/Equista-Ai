// SIMULATED embedding model and email provider. This is not a real AI model: it gives the
// same answer for the same input, so a rehearsal always goes the same way.
import { createHash } from "node:crypto"

import sharp from "sharp"

import { concepts, contentTokens } from "../../lib/language/concepts.ts"
import {
  JINA_EMBEDDING_DIMENSIONS as DIMENSIONS,
  JINA_EMBEDDING_MODEL,
} from "../../lib/matching/model.ts"

/** Every pair of texts shares this much, like the similarity floor of a real model. */
const COMMON_SHARE = 0.3

/** A fixed pseudo-random direction for a word. Different words are close to orthogonal. */
function wordDirection(word) {
  const direction = new Float64Array(DIMENSIONS)
  for (let block = 0; block * 256 < DIMENSIONS; block++) {
    const bits = createHash("sha256").update(block + ":" + word).digest()
    for (let index = 0; index < 256; index++)
      direction[block * 256 + index] = (bits[index >> 3] >> (index & 7)) & 1 ? 1 : -1
  }
  return direction
}

function unit(vector) {
  const norm = Math.hypot(...vector)
  return vector.map((value) => value / norm)
}

/** Embedding of a text: texts that share words, in any supported language, end up close. */
export function embedText(text) {
  const weights = new Map(contentTokens(text).map((token) => [token, 1]))
  // What the item is counts for more than the words around it.
  for (const { term } of concepts(text)) weights.set(term, 2)
  const sum = new Float64Array(DIMENSIONS)
  for (const [token, weight] of weights)
    wordDirection(token).forEach((value, index) => (sum[index] += value * weight))
  const words = weights.size ? unit([...sum]) : sum
  const common = unit([...wordDirection("campus item")])
  return unit(
    Array.from(
      words,
      (value, index) =>
        Math.sqrt(1 - COMMON_SHARE) * value + Math.sqrt(COMMON_SHARE) * common[index]
    )
  )
}

const FINGERPRINT_SIZE = 12

async function fingerprint(image) {
  return sharp(image)
    .resize(FINGERPRINT_SIZE, FINGERPRINT_SIZE, { fit: "fill" })
    .removeAlpha()
    .toColourspace("srgb")
    .raw()
    .toBuffer()
}

function distance(first, second) {
  let total = 0
  for (let index = 0; index < first.length; index++)
    total += Math.abs(first[index] - second[index])
  return total / first.length
}

const namedColors = {
  black: [30, 30, 34], white: [240, 240, 240], gray: [128, 128, 128], red: [200, 40, 45],
  orange: [235, 130, 40], yellow: [240, 205, 60], green: [50, 140, 80], blue: [45, 95, 190],
  purple: [120, 70, 170], pink: [235, 130, 170], brown: [120, 75, 45],
}

/** Colour of the middle of an unknown photo, the only thing the stand-in can tell. */
function mainColor(pixels) {
  const middle = [0, 0, 0]
  let count = 0
  for (let y = 4; y < 8; y++)
    for (let x = 4; x < 8; x++, count++)
      for (let channel = 0; channel < 3; channel++)
        middle[channel] += pixels[(y * FINGERPRINT_SIZE + x) * 3 + channel]
  const average = middle.map((value) => value / count)
  return Object.entries(namedColors).sort(
    ([, a], [, b]) => distance(a, average) - distance(b, average)
  )[0][0]
}

/**
 * `knownPhotos` lists `{ image, caption }`. A photo that looks like a known one gets a
 * vector close to its caption; any other photo is described by its main colour only.
 */
export async function createEmbeddingService(knownPhotos) {
  const known = await Promise.all(
    knownPhotos.map(async ({ image, caption }) => ({ caption, pixels: await fingerprint(image) }))
  )

  async function describePhoto(image) {
    const pixels = await fingerprint(image)
    const [closest] = known
      .map((photo) => ({ ...photo, away: distance(photo.pixels, pixels) }))
      .sort((a, b) => a.away - b.away)
    return closest?.away < 6 ? closest.caption : "photo " + mainColor(pixels)
  }

  return async function embeddings(request) {
    const body = await request.json()
    if (body.model !== JINA_EMBEDDING_MODEL || body.dimensions !== DIMENSIONS)
      return Response.json({ detail: "Unknown demo model" }, { status: 400 })
    const data = await Promise.all(
      body.input.map(async (input, index) => ({
        object: "embedding",
        index,
        embedding: embedText(
          "image" in input
            ? await describePhoto(Buffer.from(input.image, "base64"))
            : input.text
        ),
      }))
    )
    return Response.json({ model: body.model, object: "list", data, usage: { total_tokens: 0 } })
  }
}

/** Resend stand-in: emails are listed in the terminal, never sent. */
export function createEmailService(onEmail) {
  return async (request) => {
    const { to, subject } = await request.json()
    onEmail(to.join(", "), subject)
    return Response.json({ id: request.headers.get("idempotency-key") ?? "demo" })
  }
}
