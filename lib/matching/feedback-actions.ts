"use server"

import { revalidatePath } from "next/cache"
import { redirect } from "next/navigation"
import { requireViewer } from "@/lib/auth/viewer"
import { claimHref } from "@/lib/claims/model"
import { canStartClaim } from "@/lib/claims/repository"
import { isReportId } from "@/lib/reports/validation"
import { getReportSuggestion, recordMatchFeedback } from "./repository"
import { reportMatchHref } from "./model"

export async function saveMatchFeedback(
  reportId: string,
  candidateId: string,
  form: FormData,
  returnResult = false
) {
  if (!isReportId(reportId) || !isReportId(candidateId)) return
  const reportPath = "/workspace/reports/" + reportId
  const viewer = await requireViewer(reportPath, "Reporter")
  const verdict = form.get("verdict")
  if (verdict !== "confirmed" && verdict !== "rejected") return
  const reason = verdict === "rejected" ? form.get("reason") : null
  if (reason && !["different_item", "wrong_colour", "wrong_place", "other"].some((value) => reason === value)) return
  const saved = await recordMatchFeedback({
    actorId: viewer.id,
    reportId,
    candidateId,
    verdict,
    // Only one of the fixed reason codes above reaches here, so String() is lossless.
    reason: reason ? String(reason) : null,
  })
  revalidatePath(reportPath)
  revalidatePath(reportMatchHref(reportId, candidateId))
  revalidatePath("/workspace", "layout")
  if (!saved) {
    if (returnResult) return
    redirect(reportPath)
  }
  let href = reportPath
  if (verdict === "confirmed") {
    href = reportMatchHref(reportId, candidateId)
    const match = await getReportSuggestion(viewer.id, reportId, candidateId)
    if (match?.listing.kind === "Found") {
      const source = { foundId: match.listing.id, sourceId: reportId, candidateId }
      if (await canStartClaim(viewer.id, source)) href = claimHref(source)
    }
  }
  if (returnResult) return href
  redirect(href)
}
