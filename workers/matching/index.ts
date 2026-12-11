import type { MessageBatch, Queue } from "@cloudflare/workers-types"
import { neon } from "@neondatabase/serverless"

import { isReportId } from "../../lib/reports/validation.ts"
import {
  consume,
  dispatch,
  type MessageBody,
  type Store,
} from "./processing.ts"
import {
  approvedImageEmbedding,
  extractAttributes,
  jinaEmbedding,
} from "./providers.ts"

type Env = {
  MATCHING_QUEUE: Queue<MessageBody>
  MATCHING_DATABASE_URL: string
  JINA_API_KEY?: string
  MATCHING_BLOB_ORIGIN?: string
  BLOB_READ_WRITE_TOKEN?: string
  OPENAI_API_KEY?: string
}

function jobStore(
  env: Env
): Store & { photoEligible(job: MessageBody): Promise<boolean> } {
  const sql = neon(env.MATCHING_DATABASE_URL)
  return {
    async reserve() {
      const rows =
        await sql`SELECT job_id AS "jobId", token FROM equista.reserve_matching_jobs()`
      return rows.map(({ jobId, token }) => ({ jobId, token }))
    },
    async release({ jobId, token }) {
      await sql`SELECT equista.release_matching_job(${jobId}, ${token})`
    },
    async claim({ jobId, token }) {
      const [row] =
        await sql`SELECT * FROM equista.claim_matching_job(${jobId}, ${token})`
      if (!row) return null
      return {
        title: row.title,
        summary: row.summary,
        category: row.category,
        embeddingVersion: row.model_version,
        gptModel: row.gpt_model,
        photo: row.photo_key
          ? { key: row.photo_key, size: row.photo_size }
          : null,
        textCached: row.text_cached,
        imageCached: row.image_cached,
        attributesCached: row.attributes_cached,
      }
    },
    async checkpoint({ jobId, token }, stage, value) {
      const [row] = await sql`
        SELECT equista.checkpoint_matching_job(${jobId}, ${token}, ${stage}, ${JSON.stringify(value)}) AS saved
      `
      return row.saved === true
    },
    async photoEligible({ jobId, token }) {
      const [row] =
        await sql`SELECT equista.matching_photo_eligible(${jobId}, ${token}) AS eligible`
      return row.eligible === true
    },
    async finish({ jobId, token }, error) {
      const [row] = await sql`
        SELECT equista.finish_matching_job(${jobId}, ${token}, ${error?.code ?? null}, ${error?.retryable ?? false}) AS saved
      `
      if (row.saved && error) {
        console.warn(
          JSON.stringify({
            event: "matching_attempt_failed",
            jobId,
            code: error.code,
          })
        )
      }
    },
  }
}

function isMessage(value: unknown): value is MessageBody {
  return (
    !!value &&
    typeof value === "object" &&
    "jobId" in value &&
    "token" in value &&
    isReportId(value.jobId) &&
    isReportId(value.token)
  )
}

const worker = {
  async scheduled(_controller: unknown, env: Env) {
    await dispatch(jobStore(env), async (jobs) => {
      await env.MATCHING_QUEUE.sendBatch(jobs.map((body) => ({ body })))
    })
  },
  async queue(batch: MessageBatch<unknown>, env: Env) {
    const store = jobStore(env)
    await Promise.all(
      batch.messages.map(async (message) => {
        const job = message.body
        if (!isMessage(job)) {
          console.warn(JSON.stringify({ event: "matching_invalid_message" }))
          message.ack()
          return
        }
        try {
          await consume(job, store, {
            text: (version, text) =>
              jinaEmbedding(env.JINA_API_KEY, version, { text }),
            image: (version, photo) =>
              approvedImageEmbedding(
                {
                  blobOrigin: env.MATCHING_BLOB_ORIGIN,
                  blobToken: env.BLOB_READ_WRITE_TOKEN,
                  jinaKey: env.JINA_API_KEY,
                },
                version,
                photo,
                () => store.photoEligible(job)
              ),
            attributes: (model, terms) =>
              env.OPENAI_API_KEY ? extractAttributes(env.OPENAI_API_KEY, model, terms) : Promise.resolve(null),
          })
          message.ack()
        } catch {
          // The lease and dispatcher recover work even if every delivery fails.
          console.error(
            JSON.stringify({
              event: "matching_delivery_failed",
              jobId: job.jobId,
            })
          )
          message.retry({ delaySeconds: 60 })
        }
      })
    )
  },
}

export default worker
