/**
 * Text vectors from the model the app uses, requested through the app's own code and kept in
 * vectors.json, so every later run is offline and gives the same numbers.
 *
 * Only the synthetic texts in dataset.json are sent. `node evaluation/multilingual/vectors.mjs`
 * fetches the missing ones; nothing else in this folder touches the network.
 */
import assert from "node:assert/strict"
import { readFile, writeFile } from "node:fs/promises"
import { setTimeout as wait } from "node:timers/promises"
import { pathToFileURL } from "node:url"
import { JINA_EMBEDDING_DIMENSIONS, JINA_EMBEDDING_VERSION } from "../../lib/matching/model.ts"
import { matchingEmbeddingInput } from "../../lib/matching/text.ts"
import { jinaEmbedding, ProviderError } from "../../workers/matching/providers.ts"
import { loadDataset, sha256, SPLITS, splitReports } from "./dataset.mjs"

const file = new URL("vectors.json", import.meta.url)
const SCALE = 32767
const PARALLEL = 3
const ATTEMPTS = 7

export const vectorKey = (report) =>
  sha256(JINA_EMBEDDING_VERSION + "\n" + matchingEmbeddingInput(report.title, report.summary))

// Two bytes per number: the rounding error of a cosine stays below 0.0001.
function encode(vector) {
  const packed = Buffer.alloc(vector.length * 2)
  vector.forEach((value, index) => packed.writeInt16LE(Math.round(value * SCALE), index * 2))
  return packed.toString("base64")
}

function decode(text) {
  const packed = Buffer.from(text, "base64")
  assert.equal(packed.length, JINA_EMBEDDING_DIMENSIONS * 2, "Damaged vector")
  return Array.from({ length: JINA_EMBEDDING_DIMENSIONS }, (_, index) => packed.readInt16LE(index * 2) / SCALE)
}

async function readCache() {
  try {
    const cache = JSON.parse(await readFile(file, "utf8"))
    return cache.model === JINA_EMBEDDING_VERSION ? cache.vectors : {}
  } catch (error) {
    if (error.code === "ENOENT") return {}
    throw error
  }
}

/** Adds `text` to every report. Fails when a vector is missing: there is no stand-in for a real one. */
export async function withVectors(reports) {
  const cache = await readCache()
  return reports.map((report) => {
    const packed = cache[vectorKey(report)]
    if (!packed)
      throw new Error(`No stored vector for ${report.key}. Run: node evaluation/multilingual/vectors.mjs`)
    return { ...report, text: decode(packed) }
  })
}

/** Takes the one entry needed from .env.local. No other setting is read into the program. */
async function jinaKey() {
  if (process.env.JINA_API_KEY) return process.env.JINA_API_KEY.trim()
  const settings = await readFile(new URL("../../.env.local", import.meta.url), "utf8").catch(() => "")
  const key = /^JINA_API_KEY=["']?([^"'\r\n]+)["']?\s*$/m.exec(settings)?.[1].trim()
  if (!key) throw new Error("JINA_API_KEY is not set.")
  return key
}

async function embed(key, text) {
  for (let attempt = 1; ; attempt++) {
    try {
      return await jinaEmbedding(key, JINA_EMBEDDING_VERSION, { text })
    } catch (error) {
      if (!(error instanceof ProviderError) || !error.retryable || attempt === ATTEMPTS) throw error
      await wait(1000 * 2 ** (attempt - 1) + Math.random() * 500)
    }
  }
}

async function fetchMissing() {
  const dataset = await loadDataset()
  const reports = SPLITS.flatMap((split) => Object.values(splitReports(dataset, split)).flat())
  const vectors = await readCache()
  const missing = new Map()
  for (const report of reports)
    if (!vectors[vectorKey(report)])
      missing.set(vectorKey(report), matchingEmbeddingInput(report.title, report.summary))
  console.log(`${reports.length} texts, ${missing.size} to fetch`)
  if (missing.size === 0) return
  const key = await jinaKey()
  const queue = [...missing]
  const save = () =>
    writeFile(
      file,
      `{"model":${JSON.stringify(JINA_EMBEDDING_VERSION)},"vectors":{\n` +
        Object.keys(vectors).sort().map((id) => `"${id}":"${vectors[id]}"`).join(",\n") +
        "\n}}\n"
    )
  try {
    await Promise.all(
      Array.from({ length: PARALLEL }, async () => {
        for (let next = queue.shift(); next; next = queue.shift())
          vectors[next[0]] = encode(await embed(key, next[1]))
      })
    )
  } finally {
    // Whatever arrived before a failure is kept, so the next run continues from there.
    await save()
  }
  console.log(`Stored ${Object.keys(vectors).length} vectors`)
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  fetchMissing().catch((error) => {
    console.error("Jina request failed: " + error.message)
    process.exitCode = 1
  })
