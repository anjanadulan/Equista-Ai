"use server"

import { revalidatePath } from "next/cache"
import { redirect } from "next/navigation"
import { requireViewer } from "@/lib/auth/viewer"
import { queueMatchingJobReplay } from "@/lib/matching/repository"
import { kickMatching } from "@/lib/matching/runner"
import { isReportId } from "@/lib/reports/validation"

const path = "/workspace/admin/matching"

export async function replayMatchingJob(data: FormData) {
  const viewer = await requireViewer(path, "Administrator")
  const id = data.get("jobId")
  if (!isReportId(id)) redirect(path + "?replay=unavailable")

  let accepted: boolean
  try {
    accepted = await queueMatchingJobReplay(viewer.id, id)
  } catch {
    redirect(path + "?replay=error")
  }
  if (accepted) kickMatching()
  revalidatePath(path)
  redirect(
    path + (accepted ? "?state=queued&replay=queued" : "?replay=unavailable")
  )
}
