import {
  approveTerms,
  ProviderError,
  type Attributes,
  type Terms,
} from "./providers.ts"
import { matchingEmbeddingInput } from "../../lib/matching/text.ts"
import { PHOTO_FIRST_CATEGORY_SLUG, PHOTO_FIRST_TITLE, PHOTO_FIRST_SUMMARY } from "../../lib/reports/photo-first.ts"

export type MessageBody = { jobId: string; token: string }
export type Photo = { key: string; size: number }
export type ClaimedJob = {
  title: string
  summary: string
  category: string
  embeddingVersion: string
  gptModel: string
  photo: Photo | null
  textCached: boolean
  imageCached: boolean
  attributesCached: boolean
}

export type Store = {
  reserve(): Promise<MessageBody[]>
  release(job: MessageBody): Promise<void>
  claim(job: MessageBody): Promise<ClaimedJob | null>
  checkpoint(
    job: MessageBody,
    stage: "text" | "image" | "attributes",
    value: number[] | Attributes | null
  ): Promise<boolean>
  finish(job: MessageBody, error?: ProviderError): Promise<void>
}

export type Providers = {
  text(version: string, text: string): Promise<number[]>
  image(version: string, photo: Photo): Promise<number[] | null>
  attributes(model: string, terms: Terms): Promise<Attributes | null>
}

// Retained for the historical Wave 5 evaluation helper.
export function matchingText(terms: Terms) {
  return [
    ...terms.items,
    ...terms.colors,
    ...terms.materials,
    ...terms.shapes,
    terms.category,
  ].join(" ")
}

export async function dispatch(
  store: Pick<Store, "reserve" | "release">,
  send: (jobs: MessageBody[]) => Promise<void>
) {
  const jobs = await store.reserve()
  if (jobs.length === 0) return
  try {
    await send(jobs)
  } catch {
    console.warn(
      JSON.stringify({ event: "matching_enqueue_failed", count: jobs.length })
    )
    await Promise.all(jobs.map((job) => store.release(job)))
  }
}

export async function consume(
  message: MessageBody,
  store: Store,
  providers: Providers
) {
  const job = await store.claim(message)
  if (!job) return

  try {
    const isPhotoOnly = job.category === PHOTO_FIRST_CATEGORY_SLUG &&
      job.title === PHOTO_FIRST_TITLE && job.summary === PHOTO_FIRST_SUMMARY
    if (!job.textCached && !isPhotoOnly) {
      const embedding = await providers.text(
        job.embeddingVersion,
        matchingEmbeddingInput(job.title, job.summary)
      )
      if (!(await store.checkpoint(message, "text", embedding))) return
    }
    if (job.photo && !job.imageCached) {
      const embedding = await providers.image(job.embeddingVersion, job.photo)
      if (!embedding || !(await store.checkpoint(message, "image", embedding)))
        return
    }
    if (!job.attributesCached) {
      const terms = approveTerms(job.title, job.summary, job.category)
      const attributes = isPhotoOnly ? null : await providers.attributes(job.gptModel, terms)
      if (!(await store.checkpoint(message, "attributes", attributes))) return
    }
    await store.finish(message)
  } catch (error) {
    if (!(error instanceof ProviderError)) throw error
    await store.finish(message, error)
  }
}
