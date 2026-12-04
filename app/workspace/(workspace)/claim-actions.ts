"use server"

import { revalidatePath } from "next/cache"
import { redirect } from "next/navigation"
import { readViewer } from "@/lib/auth/viewer"
import { sealEvidence } from "@/lib/claims/crypto"
import { readClaimEvidence } from "@/lib/claims/evidence"
import {
  CLAIM_TEXT_LIMIT,
  formText,
  invalidField,
  unavailable,
} from "@/lib/claims/model"
import type { WorkflowResult } from "@/lib/claims/model"
import { getDatabase } from "@/lib/db"
import { consumeRateLimit } from "@/lib/rate-limit"
import { rateLimitMessage } from "@/lib/rate-limit-policy"
import {
  isReportId,
  parseCampusTime,
  positiveInteger,
} from "@/lib/reports/validation"

function refreshClaims() {
  revalidatePath("/workspace/claims")
  revalidatePath("/workspace/claims/[id]", "page")
  revalidatePath("/workspace/review")
  revalidatePath("/workspace/review/[id]", "page")
  revalidatePath("/workspace/review/[id]/handover", "page")
  revalidatePath("/workspace/dashboard")
  revalidatePath("/workspace/search")
  revalidatePath("/workspace/search/[id]", "page")
  revalidatePath("/workspace/reports")
  revalidatePath("/workspace/reports/[id]", "page")
  revalidatePath("/workspace/reports/[id]/edit", "page")
  revalidatePath("/workspace/reports/[id]/matches/[candidateId]", "page")
  revalidatePath("/workspace/inbox")
  revalidatePath("/workspace/admin/audit")
}

function failed(): WorkflowResult {
  return { error: { message: "Couldn’t save the change. Try again." } }
}

function conflict(message: string): WorkflowResult {
  return { error: { message } }
}

export async function submitClaim(
  _state: WorkflowResult,
  data: FormData
): Promise<WorkflowResult> {
  const { viewer } = await readViewer()
  if (viewer?.role !== "Reporter") return unavailable()
  const id = data.get("id")
  const found = data.get("foundId")
  const lost = formText(data, "lostId") || null
  const source = formText(data, "sourceId") || null
  const candidate = formText(data, "candidateId") || null
  const evidence = formText(data, "evidence")
  if (
    !isReportId(id) ||
    !isReportId(found) ||
    (source !== null && !isReportId(source)) ||
    (candidate !== null && !isReportId(candidate)) ||
    Boolean(source) !== Boolean(candidate)
  )
    return unavailable()
  if (lost !== null && !isReportId(lost))
    return invalidField("lostId", "Choose an eligible lost report.")
  if (
    !evidence ||
    evidence.length > CLAIM_TEXT_LIMIT ||
    evidence.includes("\u0000")
  )
    return invalidField(
      "evidence",
      "Enter a private identifying detail up to 1,200 characters."
    )

  const limit = await consumeRateLimit(viewer.id, "claim_submit")
  if (!limit.ok) return conflict(rateLimitMessage(limit.retryAfterSeconds))

  let sealed
  try {
    sealed = sealEvidence(evidence, process.env.CLAIM_EVIDENCE_KEYS)
  } catch {
    return conflict("Private evidence storage is unavailable. Try again later.")
  }
  let result
  try {
    const sql = getDatabase()
    const [row] = await sql`
      SELECT equista.submit_claim(${viewer.id}, ${id}, ${found}, ${lost}, ${source}, ${candidate},
        decode(${sealed.ciphertext.toString("hex")}, 'hex'), decode(${sealed.nonce.toString("hex")}, 'hex'),
        ${sealed.keyVersion}) AS result
    `
    result = row.result
  } catch {
    return failed()
  }
  if (result === "duplicate")
    return conflict("You already have a pending claim for this item.")
  if (result === "stale")
    return conflict(
      "This suggestion is no longer available. Open a current result."
    )
  if (result === "lost_report")
    return invalidField(
      "lostId",
      "Choose an open, visible lost report in the same category."
    )
  if (result !== "saved") return unavailable()
  refreshClaims()
  redirect("/workspace/claims/" + id + "?submitted=1")
}

export async function withdrawClaim(
  _state: WorkflowResult,
  data: FormData
): Promise<WorkflowResult> {
  const { viewer } = await readViewer()
  const id = data.get("id")
  if (viewer?.role !== "Reporter" || !isReportId(id)) return unavailable()
  const limit = await consumeRateLimit(viewer.id, "claim_withdraw")
  if (!limit.ok) return conflict(rateLimitMessage(limit.retryAfterSeconds))
  try {
    const sql = getDatabase()
    const [row] =
      await sql`SELECT equista.withdraw_claim(${viewer.id}, ${id}) AS result`
    if (row.result === "conflict")
      return conflict("Only pending claims can be withdrawn.")
    if (row.result !== "saved") return unavailable()
  } catch {
    return failed()
  }
  refreshClaims()
  return { saved: true }
}

export async function decideClaim(
  _state: WorkflowResult,
  data: FormData
): Promise<WorkflowResult> {
  const { viewer } = await readViewer()
  const id = data.get("id")
  const decision = data.get("decision")
  if (
    viewer?.role !== "Custodian" ||
    !isReportId(id) ||
    (decision !== "approve" && decision !== "reject" && decision !== "revoke")
  )
    return unavailable()
  const reason = formText(data, "reason")
  if (!reason || reason.length > CLAIM_TEXT_LIMIT || reason.includes("\u0000"))
    return invalidField("reason", "Enter a reason up to 1,200 characters.")
  const limit = await consumeRateLimit(viewer.id, "staff_decision")
  if (!limit.ok) return conflict(rateLimitMessage(limit.retryAfterSeconds))

  try {
    if (decision === "approve" && !(await readClaimEvidence(viewer.id, id)))
      return conflict(
        "Ownership evidence is unavailable. Review the claim before approving it."
      )
    const sql = getDatabase()
    const [row] = await sql`
      SELECT equista.decide_claim(${viewer.id}, ${id}, ${decision}, ${reason},
        ${positiveInteger(data.get("foundRevision"))}, ${positiveInteger(data.get("lostRevision"))},
        ${data.get("verifyLost") === "on"}) AS result
    `
    if (row.result === "stale")
      return conflict("A report changed. Reload the review before approving.")
    if (row.result === "conflict")
      return conflict(
        "The claim or a linked report has changed. Reload the review."
      )
    if (row.result !== "saved") return unavailable()
  } catch {
    return failed()
  }
  refreshClaims()
  return { saved: true }
}

export async function recordHandover(
  _state: WorkflowResult,
  data: FormData
): Promise<WorkflowResult> {
  const { viewer } = await readViewer()
  const id = data.get("id")
  const attempt = data.get("attempt")
  const outcome = data.get("outcome")
  if (
    viewer?.role !== "Custodian" ||
    !isReportId(id) ||
    !isReportId(attempt) ||
    (outcome !== "Completed" && outcome !== "Incomplete")
  )
    return unavailable()

  const at = parseCampusTime(formText(data, "at"))
  if (!at)
    return invalidField(
      "at",
      "Enter a valid Sri Lanka date and time in the past."
    )
  const note = formText(data, "note")
  if (
    note.length > CLAIM_TEXT_LIMIT ||
    note.includes("\u0000") ||
    (outcome === "Incomplete" && !note)
  )
    return invalidField(
      "note",
      outcome === "Incomplete"
        ? "Enter a reason up to 1,200 characters."
        : "Use up to 1,200 characters."
    )

  const limit = await consumeRateLimit(viewer.id, "staff_decision")
  if (!limit.ok) return conflict(rateLimitMessage(limit.retryAfterSeconds))

  try {
    const sql = getDatabase()
    const [row] = await sql`
      SELECT equista.record_handover(${viewer.id}, ${id}, ${attempt}, ${outcome}, ${at}, ${note}) AS result
    `
    if (row.result === "conflict")
      return conflict(
        "Handover requires an approved claim and an open, visible found report."
      )
    if (row.result !== "saved") return unavailable()
  } catch {
    return failed()
  }
  refreshClaims()
  redirect("/workspace/review/" + id)
}
