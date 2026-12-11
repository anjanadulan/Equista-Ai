"use server"

import type { Translator } from "@/lib/i18n/messages"
import { getTranslator } from "@/lib/i18n/server"
import { rateLimitMessage } from "@/lib/rate-limit-policy"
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
import { handoverKeyHex } from "@/lib/desk/codes"
import { consumeRateLimit } from "@/lib/rate-limit"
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
  revalidatePath("/workspace/desk")
  revalidatePath("/workspace/desk/items/[id]", "page")
}

function failed(t: Translator["t"]): WorkflowResult {
  return { error: { message: t("errors.validation.couldnTSaveTheChangeTryAgain") } }
}

function conflict(message: string): WorkflowResult {
  return { error: { message } }
}

export async function submitClaim(
  _state: WorkflowResult,
  data: FormData
): Promise<WorkflowResult> {
  const { t } = await getTranslator()
  const { viewer } = await readViewer()
  if (!viewer) return unavailable(t)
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
    return unavailable(t)
  if (lost !== null && !isReportId(lost))
    return invalidField(t, "lostId", t("errors.action.chooseAnEligibleLostReport"))
  if (
    !evidence ||
    evidence.length > CLAIM_TEXT_LIMIT ||
    evidence.includes("\u0000")
  )
    return invalidField(t, 
      "evidence",
      t("errors.action.enterAPrivateIdentifyingDetailUpTo")
    )

  const limit = await consumeRateLimit(viewer.id, "claim_submit")
  if (!limit.ok) return conflict(rateLimitMessage(limit.retryAfterSeconds, t))

  let sealed
  try {
    sealed = sealEvidence(evidence, process.env.CLAIM_EVIDENCE_KEYS)
  } catch {
    return conflict(t("errors.action.privateEvidenceStorageIsUnavailableTryAgain"))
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
    return failed(t)
  }
  if (result === "duplicate")
    return conflict(t("errors.action.youAlreadyHaveAPendingClaimFor"))
  if (result === "stale")
    return conflict(
      t("errors.action.thisSuggestionIsNoLongerAvailableOpen")
    )
  if (result === "lost_report")
    return invalidField(t, 
      "lostId",
      t("errors.action.chooseAnOpenVisibleLostReportIn")
    )
  if (result !== "saved") return unavailable(t)
  refreshClaims()
  redirect("/workspace/claims/" + id + "?submitted=1")
}

export async function withdrawClaim(
  _state: WorkflowResult,
  data: FormData
): Promise<WorkflowResult> {
  const { t } = await getTranslator()
  const { viewer } = await readViewer()
  const id = data.get("id")
  if (!viewer || !isReportId(id)) return unavailable(t)
  const limit = await consumeRateLimit(viewer.id, "claim_withdraw")
  if (!limit.ok) return conflict(rateLimitMessage(limit.retryAfterSeconds, t))
  try {
    const sql = getDatabase()
    const [row] =
      await sql`SELECT equista.withdraw_claim(${viewer.id}, ${id}) AS result`
    if (row.result === "conflict")
      return conflict(t("errors.action.onlyPendingClaimsCanBeWithdrawn"))
    if (row.result !== "saved") return unavailable(t)
  } catch {
    return failed(t)
  }
  refreshClaims()
  return { saved: true }
}

export async function decideClaim(
  _state: WorkflowResult,
  data: FormData
): Promise<WorkflowResult> {
  const { t } = await getTranslator()
  const { viewer } = await readViewer()
  const id = data.get("id")
  const decision = data.get("decision")
  if (
    viewer?.role !== "Custodian" ||
    !isReportId(id) ||
    (decision !== "approve" && decision !== "reject" && decision !== "revoke")
  )
    return unavailable(t)
  const reason = formText(data, "reason")
  if (!reason || reason.length > CLAIM_TEXT_LIMIT || reason.includes("\u0000"))
    return invalidField(t, "reason", t("errors.action.enterAReasonUpTo1200"))
  const key = decision === "approve" ? handoverKeyHex() : null
  if (decision === "approve" && !key)
    return conflict(t("errors.action.handoverCodesAreUnavailableTryAgainOnce"))
  const limit = await consumeRateLimit(viewer.id, "staff_decision")
  if (!limit.ok) return conflict(rateLimitMessage(limit.retryAfterSeconds, t))

  try {
    if (decision === "approve" && !(await readClaimEvidence(viewer.id, id)))
      return conflict(
        t("errors.action.ownershipEvidenceIsUnavailableReviewTheClaim")
      )
    const sql = getDatabase()
    const [row] = await sql`
      SELECT equista.decide_claim(${viewer.id}, ${id}, ${decision}, ${reason},
        ${positiveInteger(data.get("foundRevision"))}, ${positiveInteger(data.get("lostRevision"))},
        ${data.get("verifyLost") === "on"}, decode(${key}, 'hex')) AS result
    `
    if (row.result === "stale")
      return conflict(t("errors.action.aReportChangedReloadTheReviewBefore"))
    if (row.result === "conflict")
      return conflict(
        t("errors.action.theClaimOrALinkedReportHas")
      )
    if (row.result !== "saved") return unavailable(t)
  } catch {
    return failed(t)
  }
  refreshClaims()
  return { saved: true }
}

export async function recordHandover(
  _state: WorkflowResult,
  data: FormData
): Promise<WorkflowResult> {
  const { t } = await getTranslator()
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
    return unavailable(t)

  const at = parseCampusTime(formText(data, "at"))
  if (!at)
    return invalidField(t, 
      "at",
      t("errors.action.enterAValidSriLankaDateAnd")
    )
  const note = formText(data, "note")
  if (
    note.length > CLAIM_TEXT_LIMIT ||
    note.includes("\u0000") ||
    (outcome === "Incomplete" && !note)
  )
    return invalidField(t, 
      "note",
      outcome === "Incomplete"
        ? t("errors.action.enterAReasonUpTo1200")
        : t("errors.action.useUpTo1200Characters")
    )

  const pin = outcome === "Completed" ? formText(data, "pin") : null
  if (pin !== null && !/^[0-9]{6}$/.test(pin))
    return invalidField(t, "pin", t("errors.action.enterTheSixDigitHandoverPin"))
  const key = outcome === "Completed" ? handoverKeyHex() : null
  if (outcome === "Completed" && !key)
    return conflict(t("errors.action.handoverCodesAreUnavailableTryAgainOnce"))

  const limit = await consumeRateLimit(viewer.id, "staff_decision")
  if (!limit.ok) return conflict(rateLimitMessage(limit.retryAfterSeconds, t))

  try {
    const sql = getDatabase()
    const [row] = await sql`
      SELECT equista.record_handover(${viewer.id}, ${id}, ${attempt}, ${outcome}, ${at}, ${note},
        ${pin}, decode(${key}, 'hex')) AS result
    `
    if (row.result === "conflict")
      return conflict(
        t("errors.action.handoverRequiresAnApprovedClaimAndAn")
      )
    if (row.result === "pin_wrong")
      return invalidField(t, "pin", t("errors.action.thatPinIsIncorrectCheckTheClaimant"))
    if (row.result === "pin_locked")
      return invalidField(t, "pin", t("errors.action.thisPinIsLockedAfterFiveIncorrect"))
    if (row.result === "pin_expired" || row.result === "pin_unavailable")
      return invalidField(t, "pin", t("errors.action.thereIsNoActivePinRegenerateIt"))
    if (row.result !== "saved") return unavailable(t)
  } catch {
    return failed(t)
  }
  refreshClaims()
  redirect("/workspace/review/" + id)
}

export async function regenerateHandoverCode(
  _state: WorkflowResult,
  data: FormData
): Promise<WorkflowResult> {
  const { t } = await getTranslator()
  const { viewer } = await readViewer()
  const id = data.get("id")
  if (viewer?.role !== "Custodian" || !isReportId(id)) return unavailable(t)
  const key = handoverKeyHex()
  if (!key) return conflict(t("errors.action.handoverCodesAreUnavailableTryAgainOnce"))
  const limit = await consumeRateLimit(viewer.id, "handover_regenerate")
  if (!limit.ok) return conflict(rateLimitMessage(limit.retryAfterSeconds, t))
  try {
    const sql = getDatabase()
    const [row] = await sql`
      SELECT equista.regenerate_handover_code(${viewer.id}, ${id}, decode(${key}, 'hex')) AS result
    `
    if (row.result !== "saved") return unavailable(t)
  } catch {
    return failed(t)
  }
  refreshClaims()
  return { saved: true }
}
