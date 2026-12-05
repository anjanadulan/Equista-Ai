// node evaluation/corpus/capture-jina.mjs <manifest> --photos <prepared> --out vectors.json [--dry-run]
// Key sources: --key-file <path> or JINA_API_KEY already in the process environment. Never .env files.
import { readFile, rename, writeFile } from "node:fs/promises"
import path from "node:path"
import { pathToFileURL } from "node:url"
import {
  JINA_EMBEDDING_DIMENSIONS,
  JINA_EMBEDDING_MODEL,
  JINA_EMBEDDING_TASK,
  JINA_EMBEDDING_VERSION,
} from "../../lib/matching/model.ts"
import { matchingEmbeddingInput } from "../../lib/matching/text.ts"
import { validateEmbedding } from "../../workers/matching/providers.ts"
import { loadManifest, readPrepared, sha256 } from "./manifest.mjs"
import { validateManifest } from "./validate.mjs"

const endpoint = "https://api.jina.ai/v1/embeddings"

export class CaptureError extends Error {
  constructor(code) {
    super(code)
    this.code = code
  }
}

const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
const backoff = (attempt) =>
  Math.min(60_000, 1000 * 2 ** attempt) + Math.floor(Math.random() * 250)

export function chunks(list, size) {
  const out = []
  for (let i = 0; i < list.length; i += size) out.push(list.slice(i, i + size))
  return out
}

// Same request body shape as workers/matching/providers.ts, with several inputs per call.
async function post(fetchImpl, key, inputs, options) {
  const body = JSON.stringify({
    model: JINA_EMBEDDING_MODEL,
    task: JINA_EMBEDDING_TASK,
    dimensions: JINA_EMBEDDING_DIMENSIONS,
    normalized: true,
    input: inputs,
  })
  for (let attempt = 0; ; attempt++) {
    let response
    try {
      response = await fetchImpl(endpoint, {
        method: "POST",
        headers: {
          Authorization: "Bearer " + key,
          "Content-Type": "application/json",
        },
        body,
        redirect: "error",
        signal: AbortSignal.timeout(60_000),
      })
    } catch {
      if (attempt >= options.maxRetries) throw new CaptureError("network")
      await options.sleep(backoff(attempt))
      continue
    }
    if (response.status === 429 || response.status >= 500) {
      await response.body?.cancel().catch(() => {})
      if (attempt >= options.maxRetries) {
        throw new CaptureError(`http_${response.status}`)
      }
      const retryAfter = Number(response.headers?.get?.("retry-after"))
      await options.sleep(
        Number.isFinite(retryAfter) && retryAfter >= 0
          ? retryAfter * 1000
          : backoff(attempt)
      )
      continue
    }
    if (!response.ok) {
      await response.body?.cancel().catch(() => {})
      throw new CaptureError(`http_${response.status}`)
    }
    try {
      return await response.json()
    } catch {
      throw new CaptureError("response")
    }
  }
}

export function vectorsFrom(json, count) {
  if (
    !json ||
    json.model !== JINA_EMBEDDING_MODEL ||
    !Array.isArray(json.data) ||
    json.data.length !== count
  ) {
    throw new CaptureError("response")
  }
  const out = new Array(count)
  for (const row of json.data) {
    if (
      !row ||
      !Number.isInteger(row.index) ||
      row.index < 0 ||
      row.index >= count ||
      out[row.index] !== undefined
    ) {
      throw new CaptureError("response")
    }
    try {
      out[row.index] = validateEmbedding(row.embedding)
    } catch {
      throw new CaptureError("response")
    }
  }
  return out
}

export async function captureVectors(manifestFile, options = {}) {
  const {
    photosDir,
    out,
    keyFile,
    dryRun = false,
    fetchImpl = globalThis.fetch,
    sleep = delay,
    batchText = 16,
    batchImage = 4,
    maxRetries = 6,
    usdPerMillionTokens,
    imageTokensPerPhoto,
    env = process.env,
    log = console.log,
  } = options
  if (!photosDir) throw new Error("--photos <prepared dir> is required")

  const loaded = await loadManifest(manifestFile)
  const report = await validateManifest(loaded.manifest, {
    baseDir: loaded.baseDir,
  })
  if (report.errors.length) {
    throw new Error(
      "Manifest failed validation:\n- " + report.errors.join("\n- ")
    )
  }

  // Text inputs use the same scrubbed string as the production worker, so keys match.
  const texts = new Map()
  for (const item of loaded.manifest.items) {
    for (const view of item.views) {
      const text = matchingEmbeddingInput(view.title, view.summary)
      texts.set("text:" + sha256(text), text)
    }
  }

  // Photos are keyed by the SHA-256 of the prepared WebP bytes, the same bytes the harness reads.
  const { byKey } = await readPrepared(photosDir)
  const images = new Map()
  for (const item of loaded.manifest.items) {
    for (const view of item.views) {
      if (view.photo === null) continue
      const kind = view.kind.toLowerCase()
      const entry = byKey.get(`${item.item_group}/${kind}`)
      if (!entry || !entry.output) {
        throw new CaptureError(`prepared photo missing: ${item.item_group}/${kind}`)
      }
      const bytes = await readFile(path.join(photosDir, entry.output))
      const digest = sha256(bytes)
      if (digest !== entry.sha256) {
        throw new Error(`prepared photo changed: ${item.item_group}/${kind}; re-run prepare-photos`)
      }
      images.set("image:" + digest, bytes)
    }
  }

  const textRequests = chunks([...texts], batchText)
  const imageRequests = chunks([...images], batchImage)
  const requests = textRequests.length + imageRequests.length
  const textTokens = [...texts.values()].reduce(
    (sum, text) => sum + Math.ceil(text.length / 4),
    0
  )
  const estimate = {
    textInputs: texts.size,
    imageInputs: images.size,
    requests,
    textTokensEstimate: textTokens,
    usdEstimate: null,
    note: "Text tokens use a 4-characters-per-token heuristic. Check the provider's current pricing.",
  }
  if (usdPerMillionTokens !== undefined && imageTokensPerPhoto !== undefined) {
    const tokens = textTokens + images.size * imageTokensPerPhoto
    estimate.usdEstimate = (tokens * usdPerMillionTokens) / 1_000_000
  } else if (usdPerMillionTokens !== undefined) {
    estimate.note +=
      " Image cost is excluded; pass --image-tokens-per-photo to include it."
  }

  if (dryRun) {
    log(
      `Dry run: ${estimate.textInputs} text input(s), ${estimate.imageInputs} photo(s), ${estimate.requests} request(s). No network calls were made.`
    )
    log(
      `Estimated text tokens: ${estimate.textTokensEstimate}. ${estimate.usdEstimate === null ? "USD cost not estimated; pass --usd-per-million-tokens." : `Estimated USD: ${estimate.usdEstimate.toFixed(4)}.`}`
    )
    log(estimate.note)
    return { dryRun: true, ...estimate }
  }

  if (!out) throw new Error("--out <vectors.json> is required")
  const key = keyFile
    ? (await readFile(keyFile, "utf8")).trim()
    : env.JINA_API_KEY?.trim()
  if (!key) {
    throw new Error("No key: pass --key-file <path> or set JINA_API_KEY in the environment")
  }
  const retry = { maxRetries, sleep }
  const vectors = {}
  let calls = 0
  for (const batch of textRequests) {
    const json = await post(
      fetchImpl,
      key,
      batch.map(([, text]) => ({ text })),
      retry
    )
    calls++
    const rows = vectorsFrom(json, batch.length)
    batch.forEach(([k], i) => (vectors[k] = rows[i]))
  }
  for (const batch of imageRequests) {
    const json = await post(
      fetchImpl,
      key,
      batch.map(([, bytes]) => ({ image: Buffer.from(bytes).toString("base64") })),
      retry
    )
    calls++
    const rows = vectorsFrom(json, batch.length)
    batch.forEach(([k], i) => (vectors[k] = rows[i]))
  }
  const payload = {
    schema: 1,
    provider: "jina",
    model: JINA_EMBEDDING_VERSION,
    task: JINA_EMBEDDING_TASK,
    dimensions: JINA_EMBEDDING_DIMENSIONS,
    normalized: true,
    capturedAt: new Date().toISOString(),
    requests: calls,
    counts: { text: texts.size, image: images.size },
    vectors,
  }
  // Write to a temporary file first so an interrupted run never leaves a partial cache.
  const tmp = out + ".tmp"
  await writeFile(tmp, JSON.stringify(payload) + "\n")
  await rename(tmp, out)
  log(
    `Wrote ${Object.keys(vectors).length} vector(s) in ${calls} request(s) to ${out}.`
  )
  return { dryRun: false, requests: calls, vectors: Object.keys(vectors).length }
}

function parseArgs(argv) {
  const options = { manifest: null }
  const valueOf = (flag, i) => {
    if (argv[i + 1] === undefined || argv[i + 1].startsWith("--")) {
      throw new Error(`${flag} needs a value`)
    }
    return argv[i + 1]
  }
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]
    if (arg === "--dry-run") options.dryRun = true
    else if (arg === "--out") options.out = valueOf(arg, i++)
    else if (arg === "--photos") options.photosDir = valueOf(arg, i++)
    else if (arg === "--key-file") options.keyFile = valueOf(arg, i++)
    else if (arg === "--batch-text") options.batchText = Number(valueOf(arg, i++))
    else if (arg === "--batch-image") options.batchImage = Number(valueOf(arg, i++))
    else if (arg === "--usd-per-million-tokens")
      options.usdPerMillionTokens = Number(valueOf(arg, i++))
    else if (arg === "--image-tokens-per-photo")
      options.imageTokensPerPhoto = Number(valueOf(arg, i++))
    else if (arg.startsWith("--")) throw new Error(`Unknown option ${arg}`)
    else if (options.manifest === null) options.manifest = arg
    else throw new Error("Only one manifest may be given")
  }
  if (!options.manifest) throw new Error("A manifest path is required")
  return options
}

if (
  process.argv[1] &&
  pathToFileURL(process.argv[1]).href === import.meta.url
) {
  try {
    const { manifest, ...options } = parseArgs(process.argv.slice(2))
    await captureVectors(manifest, options)
  } catch (error) {
    console.error(`capture-jina failed: ${error.code ?? error.message}`)
    process.exitCode = 1
  }
}
