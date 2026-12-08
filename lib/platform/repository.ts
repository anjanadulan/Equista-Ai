import "server-only"

import { getDatabase } from "@/lib/db"

export async function consumeRateLimitBucket(
  actorId: string,
  bucket: string,
  limit: number,
  seconds: number
): Promise<boolean> {
  const [row] = await getDatabase()`
        SELECT equista.consume_rate_limit(
          ${actorId}::uuid, ${bucket}, ${limit}, make_interval(secs => ${seconds})
        ) AS ok
      `
  return row.ok === true
}

export async function closeStaleReports(batchSize: number): Promise<number> {
  const [row] = await getDatabase()`SELECT equista.close_stale_reports(${batchSize}) AS count`
  return row.count as number
}

export async function sendRetentionReminders(batchSize: number): Promise<number> {
  const [row] = await getDatabase()`SELECT equista.send_retention_reminders(${batchSize}) AS count`
  return row.count as number
}

export async function markPhotosForPurge(batchSize: number): Promise<number> {
  const [row] = await getDatabase()`SELECT equista.mark_photos_for_purge(${batchSize}) AS count`
  return row.count as number
}

export async function takePhotoPurges(batchSize: number): Promise<Array<{ object_key: string }>> {
  return (await getDatabase()`SELECT object_key FROM equista.take_photo_purges(${batchSize})`) as Array<{
    object_key: string
  }>
}

export async function markPurgedPhotoBlobDeleted(objectKey: string) {
  await getDatabase()`
        UPDATE equista.purged_photos SET blob_deleted_at = clock_timestamp()
        WHERE object_key = ${objectKey} AND blob_deleted_at IS NULL
      `
}
