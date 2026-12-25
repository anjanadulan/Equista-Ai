import { Buffer } from "node:buffer"
import {
  JINA_EMBEDDING_DIMENSIONS,
  JINA_EMBEDDING_MODEL,
  JINA_EMBEDDING_TASK,
  JINA_EMBEDDING_VERSION,
} from "../../lib/matching/model.ts"
import { MAX_PHOTO_BYTES } from "../../lib/reports/model.ts"

export type ProviderCode =
  | "jina_config"
  | "jina_unavailable"
  | "jina_response"
  | "blob_config"
  | "blob_unavailable"
  | "photo_invalid"

export class ProviderError extends Error {
  readonly code: ProviderCode
  readonly retryable: boolean

  constructor(code: ProviderCode, retryable: boolean) {
    super(code)
    this.code = code
    this.retryable = retryable
  }
}

export function validateEmbedding(value: unknown): number[] {
  if (!Array.isArray(value) || value.length !== JINA_EMBEDDING_DIMENSIONS) {
    throw new ProviderError("jina_response", false)
  }
  let norm = 0
  for (const component of value) {
    if (
      typeof component !== "number" ||
      !Number.isFinite(component) ||
      Math.abs(component) > 1.001
    ) {
      throw new ProviderError("jina_response", false)
    }
    norm += component * component
  }
  if (norm < 0.99 || norm > 1.01)
    throw new ProviderError("jina_response", false)
  return value
}

function record(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {}
}

function retryableStatus(status: number) {
  return status === 408 || status === 429 || status >= 500
}

async function providerJson(
  url: string,
  options: RequestInit,
  request: typeof fetch
): Promise<unknown> {
  let response: Response
  try {
    response = await request(url, {
      ...options,
      redirect: "error",
      signal: AbortSignal.timeout(25_000),
    })
  } catch {
    throw new ProviderError("jina_unavailable", true)
  }
  if (!response.ok) {
    const retryable = retryableStatus(response.status)
    await response.body?.cancel().catch(() => {})
    throw new ProviderError(
      retryable ? "jina_unavailable" : "jina_config",
      retryable
    )
  }
  try {
    return await response.json()
  } catch (error) {
    if (error instanceof SyntaxError) {
      throw new ProviderError("jina_response", false)
    }
    throw new ProviderError("jina_unavailable", true)
  }
}

export async function jinaEmbedding(
  token: string | undefined,
  modelVersion: string,
  input: { text: string } | { body: Uint8Array },
  request: typeof fetch = fetch
) {
  if (!token?.trim() || modelVersion !== JINA_EMBEDDING_VERSION)
    throw new ProviderError("jina_config", false)
  const content =
    "text" in input
      ? input
      : { image: Buffer.from(input.body).toString("base64") }
  const result = record(
    await providerJson(
      "https://api.jina.ai/v1/embeddings",
      {
        method: "POST",
        headers: {
          Authorization: "Bearer " + token,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          model: JINA_EMBEDDING_MODEL,
          task: JINA_EMBEDDING_TASK,
          dimensions: JINA_EMBEDDING_DIMENSIONS,
          normalized: true,
          input: [content],
        }),
      },
      request
    )
  )
  const row = Array.isArray(result.data) ? record(result.data[0]) : {}
  if (result.model !== JINA_EMBEDDING_MODEL || row.index !== 0)
    throw new ProviderError("jina_response", false)
  return validateEmbedding(row.embedding)
}

async function readPhoto(
  url: string | undefined,
  token: string | undefined,
  photo: { key: string; size: number },
  request: typeof fetch = fetch
) {
  const origin = URL.parse(url ?? "")
  if (
    origin?.protocol !== "https:" ||
    origin.username ||
    origin.password ||
    !origin.hostname.endsWith(".private.blob.vercel-storage.com") ||
    !token
  ) {
    throw new ProviderError("blob_config", false)
  }
  if (
    !/^reports\/[a-f0-9-]{36}\/[a-f0-9-]{36}\.webp$/i.test(photo.key) ||
    photo.size < 1 ||
    photo.size > MAX_PHOTO_BYTES
  ) {
    throw new ProviderError("photo_invalid", false)
  }
  let response: Response
  try {
    response = await request(new URL("/" + photo.key, origin), {
      headers: { Authorization: "Bearer " + token },
      redirect: "error",
      signal: AbortSignal.timeout(15_000),
    })
  } catch {
    throw new ProviderError("blob_unavailable", true)
  }
  if (!response.ok || !response.body) {
    await response.body?.cancel().catch(() => {})
    if (response.status === 401 || response.status === 403)
      throw new ProviderError("blob_config", false)
    if (retryableStatus(response.status))
      throw new ProviderError("blob_unavailable", true)
    throw new ProviderError("photo_invalid", false)
  }
  const reader = response.body.getReader()
  const body = new Uint8Array(photo.size)
  let offset = 0
  try {
    while (true) {
      const next = await reader.read()
      if (next.done) break
      if (offset + next.value.length > body.length)
        throw new ProviderError("photo_invalid", false)
      body.set(next.value, offset)
      offset += next.value.length
    }
  } catch (error) {
    await reader.cancel().catch(() => {})
    if (error instanceof ProviderError) throw error
    throw new ProviderError("blob_unavailable", true)
  } finally {
    reader.releaseLock()
  }
  if (offset !== photo.size) throw new ProviderError("photo_invalid", false)
  return { body }
}

export async function approvedImageEmbedding(
  config: {
    blobOrigin?: string
    blobToken?: string
    jinaKey?: string
  },
  version: string,
  photo: { key: string; size: number },
  isStillApproved: () => Promise<boolean>,
  request: typeof fetch = fetch
) {
  const image = await readPhoto(
    config.blobOrigin,
    config.blobToken,
    photo,
    request
  )
  if (!(await isStillApproved())) return null
  return jinaEmbedding(config.jinaKey, version, image, request)
}
