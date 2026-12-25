"use server"

import { revalidatePath } from "next/cache"

import { readViewer } from "@/lib/auth/viewer"
import { formText, typedValues, unavailable } from "@/lib/claims/model"
import type { WorkflowResult } from "@/lib/claims/model"
import type { MessageKey } from "@/lib/i18n/messages"
import { getTranslator } from "@/lib/i18n/server"
import { parseHiddenDetails, type DetailProblem } from "@/lib/ownership/details"
import {
  readHiddenDetails,
  runSaveHiddenDetails,
} from "@/lib/ownership/repository"
import { sealDetails } from "@/lib/ownership/sealed"
import { consumeRateLimit } from "@/lib/rate-limit"
import { rateLimitMessage } from "@/lib/rate-limit-policy"
import { isReportId } from "@/lib/reports/validation"

const problemMessages = {
  kind: "errors.ownership.kind",
  question: "errors.ownership.question",
  questionRepeated: "errors.ownership.questionRepeated",
  questionGivesAnswer: "errors.ownership.questionGivesAnswer",
  questionContact: "errors.ownership.questionContact",
  answer: "errors.ownership.answer",
  answerPublic: "errors.ownership.answerPublic",
  answerInQuestion: "errors.ownership.answerInQuestion",
  answerUnsure: "errors.ownership.answerUnsure",
  answerNumber: "errors.ownership.expectedNumber",
  alternatives: "errors.ownership.alternatives",
  options: "errors.ownership.options",
  optionsContact: "errors.ownership.optionsContact",
} as const satisfies Record<DetailProblem, MessageKey>

/** Fields are described in parseHiddenDetails; `reportId` and `stamp` identify the report. */
export async function saveHiddenDetails(
  _state: WorkflowResult,
  data: FormData
): Promise<WorkflowResult> {
  const result = await trySaveHiddenDetails(data)
  return result.saved ? result : { ...result, values: typedValues(data) }
}

async function trySaveHiddenDetails(data: FormData): Promise<WorkflowResult> {
  const { t } = await getTranslator()
  const { viewer } = await readViewer()
  const reportId = data.get("reportId")
  const stamp = formText(data, "stamp") || null
  if (
    !viewer ||
    !isReportId(reportId) ||
    (stamp !== null && !isReportId(stamp))
  )
    return unavailable(t)
  const refuse = (key: MessageKey): WorkflowResult => ({
    error: { message: t(key) },
  })

  let current
  try {
    current = await readHiddenDetails(viewer.id, reportId)
  } catch {
    return refuse("errors.validation.couldnTSaveTheChangeTryAgain")
  }
  if (!current) return unavailable(t)
  if (!current.editable) return refuse("errors.ownership.locked")
  if (current.unavailable)
    return refuse(
      "errors.action.privateEvidenceStorageIsUnavailableTryAgain"
    )
  if (current.stamp !== stamp) return refuse("errors.ownership.stale")

  const parsed = parseHiddenDetails(data, {
    existing: current.details,
    publicTexts: current.publicTexts,
    source: current.source,
  })
  if (!parsed.ok)
    return {
      error: {
        message: t("errors.validation.checkTheHighlightedFieldsAndTryAgain"),
        fields: Object.fromEntries(
          Object.entries(parsed.problems).map(([field, problem]) => [
            field,
            t(problemMessages[problem]),
          ])
        ),
      },
    }

  const limit = await consumeRateLimit(viewer.id, "ownership_details")
  if (!limit.ok)
    return { error: { message: rateLimitMessage(limit.retryAfterSeconds, t) } }

  const { details } = parsed
  let sealed
  try {
    sealed = details.length
      ? sealDetails(reportId, details, process.env.CLAIM_EVIDENCE_KEYS)
      : null
  } catch {
    return refuse(
      "errors.action.privateEvidenceStorageIsUnavailableTryAgain"
    )
  }
  try {
    const result = await runSaveHiddenDetails({
      actorId: viewer.id,
      reportId,
      stamp,
      sealed,
      count: details.length,
    })
    if (result === "locked") return refuse("errors.ownership.locked")
    if (result === "stale") return refuse("errors.ownership.stale")
    if (result !== "saved") return unavailable(t)
  } catch {
    return refuse("errors.validation.couldnTSaveTheChangeTryAgain")
  }
  revalidatePath("/workspace/reports/" + reportId)
  revalidatePath("/workspace/desk/items/" + reportId)
  revalidatePath("/workspace/claims/new")
  return { saved: true }
}
