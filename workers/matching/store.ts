import type { MessageBody, Store } from "./processing.ts"

/** The subset of a neon() client the job store needs. */
export type SqlTag = (
  strings: TemplateStringsArray,
  ...values: unknown[]
) => Promise<Record<string, unknown>[]>

export type JobStore = Store & {
  photoEligible(job: MessageBody): Promise<boolean>
}

/**
 * Lease-based job store shared by the Cloudflare Worker and the in-app runner.
 * Every write is guarded by the job's attempt token, so two runners racing for
 * the same job cannot both finish it.
 */
export function createJobStore(sql: SqlTag): JobStore {
  return {
    async reserve() {
      // Reports processed before the current attribute format are redone in small batches.
      await sql`SELECT equista.queue_outdated_matching()`
      const rows =
        await sql`SELECT job_id AS "jobId", token FROM equista.reserve_matching_jobs()`
      return rows.map(({ jobId, token }) => ({
        jobId: String(jobId),
        token: String(token),
      }))
    },
    async release({ jobId, token }) {
      await sql`SELECT equista.release_matching_job(${jobId}, ${token})`
    },
    async claim({ jobId, token }) {
      const [row] =
        await sql`SELECT * FROM equista.claim_matching_job(${jobId}, ${token})`
      if (!row) return null
      return {
        title: String(row.title),
        summary: String(row.summary),
        category: String(row.category),
        embeddingVersion: String(row.model_version),
        photo: row.photo_key
          ? { key: String(row.photo_key), size: Number(row.photo_size) }
          : null,
        textCached: row.text_cached === true,
        imageCached: row.image_cached === true,
        attributesCached: row.attributes_cached === true,
      }
    },
    async checkpoint({ jobId, token }, stage, value) {
      const [row] = await sql`
        SELECT equista.checkpoint_matching_job(${jobId}, ${token}, ${stage}, ${JSON.stringify(value)}) AS saved
      `
      return row?.saved === true
    },
    async photoEligible({ jobId, token }) {
      const [row] =
        await sql`SELECT equista.matching_photo_eligible(${jobId}, ${token}) AS eligible`
      return row?.eligible === true
    },
    async finish({ jobId, token }, error) {
      const [row] = await sql`
        SELECT equista.finish_matching_job(${jobId}, ${token}, ${error?.code ?? null}, ${error?.retryable ?? false}) AS saved
      `
      if (row?.saved && error) {
        console.warn(
          JSON.stringify({ event: "matching_attempt_failed", jobId, code: error.code })
        )
      }
    },
  }
}

/**
 * Origin of the private Vercel Blob store. An explicit origin wins; otherwise
 * it is derived from the store id embedded in the read/write token.
 */
export function privateBlobOrigin(explicit?: string, token?: string) {
  if (explicit) return explicit
  const storeId = /^vercel_blob_rw_([a-z\d]+)_/i.exec(token ?? "")?.[1]
  return storeId
    ? "https://" + storeId.toLowerCase() + ".private.blob.vercel-storage.com"
    : undefined
}
