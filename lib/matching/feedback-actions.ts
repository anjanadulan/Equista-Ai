"use server"

import { revalidatePath } from "next/cache"
import { redirect } from "next/navigation"
import { requireViewer } from "@/lib/auth/viewer"
import { claimHref } from "@/lib/claims/model"
import { canStartClaim } from "@/lib/claims/repository"
import { getDatabase } from "@/lib/db"
import { isReportId } from "@/lib/reports/validation"
import { getReportSuggestion } from "./repository"
import { reportMatchHref } from "./model"

export async function saveMatchFeedback(reportId: string, candidateId: string, form: FormData) {
  if (!isReportId(reportId) || !isReportId(candidateId)) return
  const reportPath = "/workspace/reports/" + reportId
  const viewer = await requireViewer(reportPath, "Reporter")
  const verdict = form.get("verdict")
  if (verdict !== "confirmed" && verdict !== "rejected") return
  const reason = verdict === "rejected" ? form.get("reason") : null
  if (reason && !["different_item", "wrong_colour", "wrong_place", "other"].some((value) => reason === value)) return
  const sql = getDatabase()
  const [result] = await sql`
    SELECT equista.save_match_feedback(${viewer.id}, ${reportId}, ${candidateId}, ${verdict}, ${reason || null}) AS saved
  `
  revalidatePath(reportPath)
  revalidatePath(reportMatchHref(reportId, candidateId))
  revalidatePath("/workspace", "layout")
  if (!result.saved || verdict === "rejected") redirect(reportPath)
  const match = await getReportSuggestion(viewer.id, reportId, candidateId)
  if (match?.listing.kind === "Found") {
    const source = { foundId: match.listing.id, sourceId: reportId, candidateId }
    if (await canStartClaim(viewer.id, source)) redirect(claimHref(source))
  }
  redirect(reportMatchHref(reportId, candidateId))
}
