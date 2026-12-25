"use server"

import type { MessageKey, Translator } from "@/lib/i18n/messages"
import { getTranslator } from "@/lib/i18n/server"
import { rateLimitMessage } from "@/lib/rate-limit-policy"
import { revalidatePath } from "next/cache"
import { redirect } from "next/navigation"
import { readViewer } from "@/lib/auth/viewer"
import { sealEvidence } from "@/lib/claims/crypto"
import {
  getHandoverTarget,
  readClaimProof,
  readFinderWords,
  runConfirmApproval,
  runDecideClaim,
  runInstantApproval,
  runRecordHandover,
  runRegenerateHandoverCode,
  runSubmitClaim,
  runWithdrawClaim,
} from "@/lib/claims/repository"
import {
  CLAIM_TEXT_LIMIT,
  formText,
  invalidField,
  typedValues,
  unavailable,
} from "@/lib/claims/model"
import type { WorkflowResult } from "@/lib/claims/model"
import { handoverKeyHex } from "@/lib/desk/codes"
import { getDeskState, runReceiveDeskItem } from "@/lib/desk/repository"
import { parseAnswers, type AnswerProblem } from "@/lib/ownership/details"
import {
  detailTexts,
  INSTANT_RULE,
  namesValuable,
  provesInstantly,
} from "@/lib/ownership/instant"
import { getOwnershipChallenge } from "@/lib/ownership/repository"
import { assessOwnership } from "@/lib/ownership/score"
import { sealClaimAnswers } from "@/lib/ownership/sealed"
import { consumeRateLimit } from "@/lib/rate-limit"
import { transitionReport } from "@/lib/reports/repository"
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

const answerMessages = {
  missing: "errors.ownership.answerOrUnsure",
  length: "errors.ownership.answerLength",
  number: "errors.ownership.answerNumber",
  option: "errors.ownership.answerOption",
} as const satisfies Record<AnswerProblem, MessageKey>

export async function submitClaim(
  _state: WorkflowResult,
  data: FormData
): Promise<WorkflowResult> {
  const result = await trySubmitClaim(data)
  if (result !== "saved") return { ...result, values: typedValues(data) }
  refreshClaims()
  redirect("/workspace/claims/" + data.get("id") + "?submitted=1")
}

async function trySubmitClaim(
  data: FormData
): Promise<WorkflowResult | "saved"> {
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

  let challenge
  try {
    challenge = await getOwnershipChallenge(
      viewer.id,
      { foundId: found, sourceId: source, candidateId: candidate },
      { claimId: id, lostId: lost }
    )
  } catch {
    return failed(t)
  }
  if (challenge?.unavailable)
    return conflict(t("errors.action.privateEvidenceStorageIsUnavailableTryAgain"))
  const answers = challenge && parseAnswers(data, challenge.details)
  if (answers?.outdated) return conflict(t("errors.ownership.questionsChanged"))
  if (answers && !answers.ok)
    return {
      error: {
        message: t("errors.validation.checkTheHighlightedFieldsAndTryAgain"),
        fields: Object.fromEntries(
          Object.entries(answers.problems).map(([field, problem]) => [
            field,
            t(answerMessages[problem]),
          ])
        ),
      },
    }
  // Without a challenge the claim is already saved or cannot start, and the database says which.
  const provesNothing =
    challenge && !evidence && answers?.answers.every(({ answer }) => !answer)
  if (
    provesNothing ||
    evidence.length > CLAIM_TEXT_LIMIT ||
    evidence.includes("\u0000")
  )
    return invalidField(
      t,
      "evidence",
      t("errors.action.enterAPrivateIdentifyingDetailUpTo")
    )

  const limit = await consumeRateLimit(viewer.id, "claim_submit")
  if (!limit.ok) return conflict(rateLimitMessage(limit.retryAfterSeconds, t))

  const keys = process.env.CLAIM_EVIDENCE_KEYS
  let sealed
  let sealedAnswers = null
  let assessment = null
  try {
    sealed = evidence ? sealEvidence(evidence, keys) : null
    if (challenge && answers) {
      assessment = assessOwnership({
        ...challenge,
        answers: answers.answers,
        statement: evidence,
      })
      sealedAnswers = {
        stamp: challenge.stamp,
        attempt: challenge.attempt,
        questionCount: challenge.details.length,
        sealed: sealClaimAnswers(
          id,
          { details: challenge.details, answers: answers.answers, assessment },
          keys
        ),
      }
    }
  } catch {
    return conflict(t("errors.action.privateEvidenceStorageIsUnavailableTryAgain"))
  }
  let result
  try {
    result = await runSubmitClaim({
      actorId: viewer.id,
      id,
      foundId: found,
      lostId: lost,
      sourceId: source,
      candidateId: candidate,
      evidence: sealed,
      answers: sealedAnswers,
    })
  } catch {
    return failed(t)
  }
  if (result === "duplicate")
    return conflict(t("errors.action.youAlreadyHaveAPendingClaimFor"))
  if (result === "stale")
    return conflict(
      t("errors.action.thisSuggestionIsNoLongerAvailableOpen")
    )
  if (result === "questions")
    return conflict(t("errors.ownership.questionsChanged"))
  if (result === "lost_report")
    return invalidField(t, 
      "lostId",
      t("errors.action.chooseAnOpenVisibleLostReportIn")
    )
  if (result !== "saved") return unavailable(t)
  if (challenge && assessment && provesInstantly(assessment))
    await approveInstantly(viewer.id, id, found, detailTexts(challenge.details))
  return "saved"
}

/** The claim is already saved, so whatever stops this only means that it waits for staff. */
async function approveInstantly(actorId: string, id: string, foundId: string, secrets: string[]) {
  const keyHex = handoverKeyHex()
  if (!keyHex) return
  try {
    const { revision, texts } = await readFinderWords(foundId)
    if (namesValuable([...texts, ...secrets])) return
    await runInstantApproval({ actorId, id, foundRevision: revision, rule: INSTANT_RULE, keyHex })
  } catch {
    console.error("Automatic approval failed; the claim waits for staff.")
  }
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
    const result = await runWithdrawClaim(viewer.id, id)
    if (result === "conflict")
      return conflict(t("errors.action.onlyPendingClaimsCanBeWithdrawn"))
    if (result !== "saved") return unavailable(t)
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
  const lostRevision = positiveInteger(data.get("lostRevision"))
  const sameItem = data.get("sameItem")
  const fields: Record<string, string> = {}
  if (decision === "approve" && lostRevision && sameItem !== "yes" && sameItem !== "no")
    fields.sameItem = t("errors.action.answerSameItem")
  if (!reason || reason.length > CLAIM_TEXT_LIMIT || reason.includes("\u0000"))
    fields.reason = t("errors.action.enterAReasonUpTo1200")
  if (Object.keys(fields).length)
    return { error: { message: t("errors.validation.checkTheHighlightedFieldsAndTryAgain"), fields } }
  const key = decision === "approve" ? handoverKeyHex() : null
  if (decision === "approve" && !key)
    return conflict(t("errors.action.handoverCodesAreUnavailableTryAgainOnce"))
  const limit = await consumeRateLimit(viewer.id, "staff_decision")
  if (!limit.ok) return conflict(rateLimitMessage(limit.retryAfterSeconds, t))

  try {
    if (decision === "approve" && !(await readClaimProof(viewer.id, id)).complete)
      return conflict(
        t("errors.action.ownershipEvidenceIsUnavailableReviewTheClaim")
      )
    const result = await runDecideClaim({
      actorId: viewer.id,
      id,
      decision,
      reason,
      foundRevision: positiveInteger(data.get("foundRevision")),
      lostRevision,
      verifyLost: decision === "approve" && sameItem === "yes",
      keyHex: key,
    })
    if (result === "stale")
      return conflict(t("errors.action.aReportChangedReloadTheReviewBefore"))
    if (result === "conflict")
      return conflict(
        t("errors.action.theClaimOrALinkedReportHas")
      )
    if (result !== "saved") return unavailable(t)
  } catch {
    return failed(t)
  }
  refreshClaims()
  return { saved: true }
}

/** A custodian compared the answers behind an automatic approval and stands behind it. */
export async function confirmApproval(
  _state: WorkflowResult,
  data: FormData
): Promise<WorkflowResult> {
  const { t } = await getTranslator()
  const { viewer } = await readViewer()
  const id = data.get("id")
  if (viewer?.role !== "Custodian" || !isReportId(id)) return unavailable(t)
  const limit = await consumeRateLimit(viewer.id, "staff_decision")
  if (!limit.ok) return conflict(rateLimitMessage(limit.retryAfterSeconds, t))
  try {
    if (!(await readClaimProof(viewer.id, id)).complete)
      return conflict(t("errors.action.ownershipEvidenceIsUnavailableReviewTheClaim"))
    const result = await runConfirmApproval(viewer.id, id)
    if (result === "conflict") return conflict(t("errors.action.theClaimOrALinkedReportHas"))
    if (result !== "saved") return unavailable(t)
  } catch {
    return failed(t)
  }
  refreshClaims()
  return { saved: true }
}

/** `elsewhere`: a colleague already received it in another place, and the page now shows which. */
export type ReceiveResult = WorkflowResult & { elsewhere?: true }

/** For an item that was reported online and that its finder now brings to the desk. */
export async function receiveDeskItem(
  _state: ReceiveResult,
  data: FormData
): Promise<ReceiveResult> {
  const { t } = await getTranslator()
  const { viewer } = await readViewer()
  const id = data.get("id")
  if (viewer?.role !== "Custodian" || !isReportId(id)) return unavailable(t)
  const location = formText(data, "locationId")
  const noPlace = () =>
    invalidField(t, "locationId", t("errors.action.chooseAnActiveStorageLocation"))
  if (!isReportId(location)) return noPlace()
  const limit = await consumeRateLimit(viewer.id, "desk_custody")
  if (!limit.ok) return conflict(rateLimitMessage(limit.retryAfterSeconds, t))
  try {
    const result = await runReceiveDeskItem(viewer.id, id, location)
    if (result === "desk_location") return noPlace()
    if (result === "conflict") {
      if (!(await getDeskState(viewer.id, id))?.deskPlace)
        return conflict(t("errors.action.itemCannotBeReceived"))
      refreshClaims()
      return { ...conflict(t("errors.action.itemReceivedElsewhere")), elsewhere: true }
    }
    if (result !== "saved") return unavailable(t)
  } catch {
    return failed(t)
  }
  refreshClaims()
  return { saved: true }
}

/** After the return: the owner closes the lost report that staff left open. */
export async function closeReturnedReport(
  _state: WorkflowResult,
  data: FormData
): Promise<WorkflowResult> {
  const { t } = await getTranslator()
  const { viewer } = await readViewer()
  const id = data.get("id")
  const revision = positiveInteger(data.get("revision"))
  if (!viewer || !isReportId(id) || !revision) return unavailable(t)
  const limit = await consumeRateLimit(viewer.id, "report_update")
  if (!limit.ok) return conflict(rateLimitMessage(limit.retryAfterSeconds, t))
  try {
    if ((await transitionReport(viewer.id, id, revision, "Closed")) !== "saved")
      return conflict(t("errors.action.theStatusChangeCouldNotBeConfirmed"))
  } catch {
    return failed(t)
  }
  refreshClaims()
  return { saved: true }
}

/** `pin` says what is wrong with the PIN, so the page can offer the right next step. */
export type HandoverResult = WorkflowResult & {
  pin?: "wrong" | "locked" | "expired"
}

export async function recordHandover(
  _state: HandoverResult,
  data: FormData
): Promise<HandoverResult> {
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
    // Nobody has compared these answers with the item yet, so it happens now.
    if (outcome === "Completed" && (await getHandoverTarget(viewer.id, id))?.instant === "open") {
      if (data.get("compared") !== "yes")
        return invalidField(t, "compared", t("errors.action.compareTheAnswersFirst"))
      if (!(await readClaimProof(viewer.id, id)).complete)
        return conflict(t("errors.action.ownershipEvidenceIsUnavailableReviewTheClaim"))
    }
    const result = await runRecordHandover({
      actorId: viewer.id,
      id,
      attempt,
      outcome,
      at,
      note,
      pin,
      keyHex: key,
    })
    if (result === "conflict")
      return conflict(
        t("errors.action.handoverRequiresAnApprovedClaimAndAn")
      )
    if (result === "contested") {
      refreshClaims()
      return conflict(t("handing.contestedTitle"))
    }
    const wrongPin = (pin: HandoverResult["pin"], message: string): HandoverResult => ({
      ...invalidField(t, "pin", message),
      pin,
    })
    if (result === "pin_wrong")
      return wrongPin("wrong", t("errors.action.thatPinIsIncorrectCheckTheClaimant"))
    if (result === "pin_locked")
      return wrongPin("locked", t("errors.action.thisPinIsLockedAfterFiveIncorrect"))
    if (result === "pin_expired" || result === "pin_unavailable")
      return wrongPin("expired", t("errors.action.thereIsNoActivePinRegenerateIt"))
    if (result !== "saved") return unavailable(t)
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
    const result = await runRegenerateHandoverCode(viewer.id, id, key)
    if (result !== "saved") return unavailable(t)
  } catch {
    return failed(t)
  }
  refreshClaims()
  return { saved: true }
}
