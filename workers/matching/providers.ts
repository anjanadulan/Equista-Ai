import { Buffer } from "node:buffer"
import {
  JINA_EMBEDDING_DIMENSIONS,
  JINA_EMBEDDING_MODEL,
  JINA_EMBEDDING_TASK,
  JINA_EMBEDDING_VERSION,
} from "../../lib/matching/model.ts"
import { MAX_PHOTO_BYTES } from "../../lib/reports/model.ts"
import { scrubbedMatchingText } from "../../lib/matching/text.ts"

export type ProviderCode =
  | "jina_config"
  | "jina_unavailable"
  | "jina_response"
  | "blob_config"
  | "blob_unavailable"
  | "photo_invalid"
  | "gpt_config"
  | "gpt_unavailable"
  | "gpt_response"

export class ProviderError extends Error {
  readonly code: ProviderCode
  readonly retryable: boolean

  constructor(code: ProviderCode, retryable: boolean) {
    super(code)
    this.code = code
    this.retryable = retryable
  }
}

const vocabulary = {
  items:
    "bottle tumbler flask mug bag backpack pouch purse wallet umbrella headphones earphones earbuds charger cable adapter phone tablet laptop calculator notebook pencil pen case glasses keys watch",
  colors:
    "black white gray red orange yellow green blue purple pink brown beige silver gold clear",
  materials:
    "metal steel aluminum plastic glass fabric leather nylon polyester rubber silicone wood paper",
  shapes: "round oval square rectangular cylindrical flat",
} as const

export function approveTerms(title: string, summary: string, category: string) {
  const cleaned = scrubbedMatchingText(title, summary).toLowerCase()
  const tokens = new Set(cleaned.match(/[a-z0-9_-]+/g))
  if (tokens.has("grey")) tokens.add("gray")
  if (tokens.has("aluminium")) tokens.add("aluminum")
  const approved = (words: string) =>
    words.split(" ").filter((word) => tokens.has(word))
  const items = approved(vocabulary.items)
  const fallback: Record<string, string> = {
    bottles: "bottle",
    electronics: "electronic item",
    umbrellas: "umbrella",
    bags: "bag",
    stationery: "stationery item",
  }
  return {
    items,
    colors: approved(vocabulary.colors),
    materials: approved(vocabulary.materials),
    shapes: approved(vocabulary.shapes),
    category: Object.hasOwn(fallback, category) ? fallback[category] : "item",
  }
}

export type Terms = ReturnType<typeof approveTerms>
export type Attributes = {
  item: string | null
  colors: string[]
  materials: string[]
  shape: string | null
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
  service: "jina" | "gpt",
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
    throw new ProviderError(`${service}_unavailable`, true)
  }
  if (!response.ok) {
    const retryable = retryableStatus(response.status)
    await response.body?.cancel().catch(() => {})
    throw new ProviderError(
      retryable ? `${service}_unavailable` : `${service}_config`,
      retryable
    )
  }
  try {
    return await response.json()
  } catch (error) {
    if (error instanceof SyntaxError) {
      throw new ProviderError(`${service}_response`, false)
    }
    throw new ProviderError(`${service}_unavailable`, true)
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
      "jina",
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

export async function extractAttributes(
  token: string | undefined,
  model: string,
  terms: Terms,
  request: typeof fetch = fetch
): Promise<Attributes | null> {
  const { items, colors, materials, shapes } = terms
  if (items.length + colors.length + materials.length + shapes.length === 0)
    return null
  if (!token) throw new ProviderError("gpt_config", false)
  const choice = (values: string[]) => ({
    type: ["string", "null"],
    enum: [null, ...values],
  })
  const list = (values: string[]) => ({
    type: "array",
    items: values.length
      ? { type: "string", enum: values }
      : { type: "string" },
    maxItems: values.length,
  })
  const result = record(
    await providerJson(
      "https://api.openai.com/v1/responses",
      {
        method: "POST",
        headers: {
          Authorization: "Bearer " + token,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          model,
          store: false,
          reasoning: { effort: "none" },
          max_output_tokens: 256,
          instructions:
            "Extract item attributes from the supplied approved terms. Only use supplied values. Use null or an empty array when unsupported.",
          input: JSON.stringify({ items, colors, materials, shapes }),
          text: {
            format: {
              type: "json_schema",
              name: "equista_item_attributes",
              strict: true,
              schema: {
                type: "object",
                additionalProperties: false,
                required: ["item", "colors", "materials", "shape"],
                properties: {
                  item: choice(items),
                  colors: list(colors),
                  materials: list(materials),
                  shape: choice(shapes),
                },
              },
            },
          },
        }),
      },
      "gpt",
      request
    )
  )
  if (result.status !== "completed" || !Array.isArray(result.output)) {
    throw new ProviderError("gpt_response", false)
  }
  const content = result.output
    .map(record)
    .filter((entry) => entry.type === "message" && Array.isArray(entry.content))
    .flatMap((entry) => (entry.content as unknown[]).map(record))
  const output =
    content.length === 1 && content[0].type === "output_text" && content[0].text
  const matches = (value: unknown, values: string[]): value is string | null =>
    value === null || (typeof value === "string" && values.includes(value))
  const matchesList = (value: unknown, values: string[]): value is string[] =>
    Array.isArray(value) &&
    value.every((item) => typeof item === "string" && values.includes(item))
  try {
    const parsed = record(
      typeof output === "string" ? JSON.parse(output) : null
    )
    if (
      Object.keys(parsed).length === 4 &&
      matches(parsed.item, items) &&
      matches(parsed.shape, shapes) &&
      matchesList(parsed.colors, colors) &&
      matchesList(parsed.materials, materials)
    ) {
      return {
        item: parsed.item,
        shape: parsed.shape,
        colors: [...new Set(parsed.colors)],
        materials: [...new Set(parsed.materials)],
      }
    }
  } catch {
    // The response is never included in the failure record.
  }
  throw new ProviderError("gpt_response", false)
}
