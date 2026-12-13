import type { MessageBatch, Queue } from "@cloudflare/workers-types"
import { neon } from "@neondatabase/serverless"

import { isReportId } from "../../lib/reports/validation.ts"
import { consume, dispatch, type MessageBody } from "./processing.ts"
import { createJobStore, privateBlobOrigin, type SqlTag } from "./store.ts"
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

function jobStore(env: Env) {
  return createJobStore(neon(env.MATCHING_DATABASE_URL) as unknown as SqlTag)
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
                  blobOrigin: privateBlobOrigin(env.MATCHING_BLOB_ORIGIN, env.BLOB_READ_WRITE_TOKEN),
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
