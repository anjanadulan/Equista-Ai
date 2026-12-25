import "server-only"

import { BlobNotFoundError, del } from "@vercel/blob"
import {
  closeStaleReports,
  markPhotosForPurge,
  markPurgedPhotoBlobDeleted,
  sendRetentionReminders,
  takePhotoPurges,
} from "@/lib/platform/repository"
import { checkOldListings } from "@/lib/reports/repository"

const batchSize = 25

export async function runRetention() {
  const closed = await closeStaleReports(batchSize)
  const reminded = await sendRetentionReminders(batchSize)
  const marked = await markPhotosForPurge(batchSize)
  const objects = await takePhotoPurges(batchSize)
  const checked = await checkOldListings(batchSize)

  const results = await Promise.allSettled(
    objects.map(async ({ object_key: key }) => {
      try {
        await del(key)
      } catch (error) {
        if (!(error instanceof BlobNotFoundError)) throw error
      }
      await markPurgedPhotoBlobDeleted(key)
    })
  )
  const failed = results.filter((result) => result.status === "rejected").length

  return {
    reportsClosed: closed,
    remindersSent: reminded,
    photosMarked: marked,
    blobsDeleted: objects.length - failed,
    blobFailures: failed,
    listingsChecked: checked,
  }
}
