"use server"

import { revalidatePath } from "next/cache"
import { redirect } from "next/navigation"
import { requireViewer } from "@/lib/auth/viewer"
import { reportMatchHref } from "@/lib/matching/model"
import { readMatchAlert } from "@/lib/matching/repository"

export async function markMatchRead(id: string, open: boolean) {
  const viewer = await requireViewer("/workspace/inbox", "Reporter")
  const match = await readMatchAlert(viewer.id, id)
  if (!match) redirect("/workspace/inbox?unavailable=1")

  revalidatePath("/workspace", "layout")
  if (open) redirect(reportMatchHref(match.reportId, match.candidateId))
}
