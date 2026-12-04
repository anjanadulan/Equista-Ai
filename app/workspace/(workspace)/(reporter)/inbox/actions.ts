"use server"

import { revalidatePath } from "next/cache"
import { redirect } from "next/navigation"
import { workspaceReturnTo } from "@/lib/auth/policy"
import { requireViewer } from "@/lib/auth/viewer"
import { reportMatchHref } from "@/lib/matching/model"
import { readMatchAlert } from "@/lib/matching/repository"
import {
  readAllInboxEntries,
  readInboxEntry,
} from "@/lib/notifications/repository"

const inbox = "/workspace/inbox"

export async function markInboxRead(source: string, id: string, open: boolean) {
  const viewer = await requireViewer(inbox)
  let href: string | null
  if (source === "match" && viewer.role === "Reporter") {
    const match = await readMatchAlert(viewer.id, id)
    if (!match) redirect(inbox + "?unavailable=1")
    href = reportMatchHref(match.reportId, match.candidateId)
  } else if (source === "notification" || source === "thanks") {
    const entry = await readInboxEntry(viewer.id, source, id)
    if (!entry) redirect(inbox + "?unavailable=1")
    href = entry.href
  } else {
    redirect(inbox + "?unavailable=1")
  }

  revalidatePath("/workspace", "layout")
  if (open && href) redirect(workspaceReturnTo(href))
}

export async function markAllInboxRead() {
  const viewer = await requireViewer(inbox)
  await readAllInboxEntries(viewer.id)
  revalidatePath("/workspace", "layout")
}
