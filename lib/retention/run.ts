import "server-only"

import { BlobNotFoundError, del } from "@vercel/blob"
import { getDatabase } from "@/lib/db"

const batchSize = 25

export async function runRetention() {
  const sql = getDatabase()
  const [closed] = await sql`SELECT equista.close_stale_reports(${batchSize}) AS count`
  const [reminded] = await sql`SELECT equista.send_retention_reminders(${batchSize}) AS count`
  const [marked] = await sql`SELECT equista.mark_photos_for_purge(${batchSize}) AS count`
  const objects = await sql`SELECT object_key FROM equista.take_photo_purges(${batchSize})`

  const results = await Promise.allSettled(
    objects.map(async ({ object_key: key }) => {
      try {
        await del(key)
      } catch (error) {
        if (!(error instanceof BlobNotFoundError)) throw error
      }
      await sql`
        UPDATE equista.purged_photos SET blob_deleted_at = clock_timestamp()
        WHERE object_key = ${key} AND blob_deleted_at IS NULL
      `
    })
  )
  const failed = results.filter((result) => result.status === "rejected").length

  return {
    reportsClosed: closed.count as number,
    remindersSent: reminded.count as number,
    photosMarked: marked.count as number,
    blobsDeleted: objects.length - failed,
    blobFailures: failed,
  }
}
