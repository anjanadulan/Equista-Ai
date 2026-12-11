"use server"

import { revalidatePath } from "next/cache"
import { redirect } from "next/navigation"
import { requireViewer } from "@/lib/auth/viewer"
import { getDatabase } from "@/lib/db"
import { isReportId } from "@/lib/reports/validation"

const path = "/workspace/admin/matching"

export async function replayMatchingJob(data: FormData) {
  const viewer = await requireViewer(path, "Administrator")
  const id = data.get("jobId")
  if (!isReportId(id)) redirect(path + "?replay=unavailable")

  let accepted: boolean
  try {
    const sql = getDatabase()
    const [row] =
      await sql`SELECT equista.replay_matching_job(${viewer.id}, ${id}) AS accepted`
    accepted = row.accepted === true
  } catch {
    redirect(path + "?replay=error")
  }
  revalidatePath(path)
  redirect(
    path + (accepted ? "?state=queued&replay=queued" : "?replay=unavailable")
  )
}
