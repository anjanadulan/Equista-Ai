import "server-only"

import { after } from "next/server"

import { getDatabase } from "@/lib/db"
import { consume } from "@/workers/matching/processing.ts"
import {
  approvedImageEmbedding,
  extractAttributes,
  jinaEmbedding,
} from "@/workers/matching/providers.ts"
import {
  createJobStore,
  privateBlobOrigin,
  type SqlTag,
} from "@/workers/matching/store.ts"

/**
 * In-app matching runner.
 *
 * The Cloudflare Worker drains the queue once a minute. That is too slow for a
 * person watching their report, and on a database with no Worker attached the
 * queue never drains at all. This runner processes due jobs in the Next.js
 * process right after a save (and whenever a reporter is waiting on results),
 * using the same lease-guarded SQL as the Worker, so both can run side by side.
 */

let draining: Promise<number> | null = null

/**
 * Process every due job once. Concurrent callers in the same process share a
 * single drain; other processes are kept apart by the database leases.
 */
export function drainMatchingJobs(): Promise<number> {
  draining ??= runDrain().finally(() => {
    draining = null
  })
  return draining
}

/** Jobs processed at once, to stay clear of provider rate limits. */
const CONCURRENCY = 4

async function runDrain() {
  // Without the embedding key every job would fail for good; leave the queue to the Worker.
  if (!process.env.JINA_API_KEY) return 0
  const store = createJobStore(getDatabase() as unknown as SqlTag)
  const jobs = await store.reserve()
  const config = {
    jinaKey: process.env.JINA_API_KEY,
    blobOrigin: privateBlobOrigin(
      process.env.MATCHING_BLOB_ORIGIN,
      process.env.BLOB_READ_WRITE_TOKEN
    ),
    blobToken: process.env.BLOB_READ_WRITE_TOKEN,
    openAiKey: process.env.OPENAI_API_KEY,
  }
  const pending = [...jobs]
  const lane = async () => {
    for (let job = pending.shift(); job; job = pending.shift()) {
      try {
        await consume(job, store, {
          text: (version, text) =>
            jinaEmbedding(config.jinaKey, version, { text }),
          image: (version, photo) =>
            approvedImageEmbedding(
              config,
              version,
              photo,
              () => store.photoEligible(job)
            ),
          attributes: (model, terms) =>
            config.openAiKey
              ? extractAttributes(config.openAiKey, model, terms)
              : Promise.resolve(null),
        })
      } catch {
        // The job's lease expires and the next drain retries it.
        console.error(
          JSON.stringify({ event: "matching_inline_failed", jobId: job.jobId })
        )
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(CONCURRENCY, jobs.length) }, lane))
  return jobs.length
}

/** Schedule a drain after the current response is sent. Never throws. */
export function kickMatching() {
  try {
    after(() => drainMatchingJobs().catch(() => 0))
  } catch {
    void drainMatchingJobs().catch(() => 0)
  }
}
