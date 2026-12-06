import { jinaEmbedding } from "../../workers/matching/providers.ts"
import { JINA_EMBEDDING_VERSION } from "../matching/model.ts"
import { normalizeReportPhoto } from "../reports/photo-image.ts"

export const photoSearchFallback = "Photo search is unavailable. Try keyword search."

export async function embedSearchPhoto(photo: File, key: string | undefined, request: typeof fetch = fetch) {
  if (!key?.trim()) return { error: photoSearchFallback } as const
  let body: Buffer
  try {
    body = await normalizeReportPhoto(photo)
  } catch {
    return { error: "Choose a valid still JPEG, PNG, or WebP photo up to 4 MiB and 20 megapixels." } as const
  }

  try {
    return { vector: await jinaEmbedding(key, JINA_EMBEDDING_VERSION, { body }, request) } as const
  } catch {
    return { error: photoSearchFallback } as const
  }
}
