"use server"

import type { Translator } from "@/lib/i18n/messages"
import { getTranslator } from "@/lib/i18n/server"
import { rateLimitMessage } from "@/lib/rate-limit-policy"
import { revalidatePath } from "next/cache"
import { readViewer } from "@/lib/auth/viewer"
import { formText, invalidField, unavailable } from "@/lib/claims/model"
import type { WorkflowResult } from "@/lib/claims/model"
import {
  QUICK_REASON,
  runAssignStaffRole,
  runManageTaxonomy,
  runModerateReport,
  setInstantApproval,
} from "@/lib/staff/repository"
import { kickMatching } from "@/lib/matching/runner"
import { consumeRateLimit } from "@/lib/rate-limit"
import { isReportId, positiveInteger } from "@/lib/reports/validation"

function failed(t: Translator["t"]): WorkflowResult {
  return { error: { message: t("errors.validation.couldnTSaveTheChangeTryAgain") } }
}

async function staffLimit(actorId: string): Promise<WorkflowResult | null> {
  const { t } = await getTranslator()
  const limit = await consumeRateLimit(actorId, "staff_decision")
  if (limit.ok) return null
  return { error: { message: rateLimitMessage(limit.retryAfterSeconds, t) } }
}

export async function moderateReport(
  _state: WorkflowResult,
  data: FormData
): Promise<WorkflowResult> {
  const { t } = await getTranslator()
  const { viewer } = await readViewer()
  const id = data.get("id")
  const hidden = data.get("hidden")
  const visibilityRevision = positiveInteger(data.get("visibilityRevision"))
  const revision = positiveInteger(data.get("revision"))
  if (
    viewer?.role !== "Custodian" ||
    !isReportId(id) ||
    visibilityRevision === null ||
    revision === null ||
    (hidden !== "hide" && hidden !== "restore")
  )
    return unavailable(t)
  const reason = data.get("quick") === "1" ? QUICK_REASON : formText(data, "reason")
  if (!reason || reason.length > 320 || reason.includes("\u0000"))
    return invalidField(t, "reason", t("errors.action.enterAReasonUpTo320Characters"))
  const limited = await staffLimit(viewer.id)
  if (limited) return limited

  try {
    const result = await runModerateReport({
      actorId: viewer.id,
      id,
      hidden: hidden === "hide",
      reason,
      visibilityRevision,
      revision,
    })
    if (result === "conflict")
      return {
        error: {
          message: t("errors.action.listingVisibilityChangedReloadAndReviewThe"),
        },
      }
    if (result !== "saved") return unavailable(t)
  } catch {
    return failed(t)
  }
  // Restoring a listing queues matching for it again.
  if (hidden === "restore") kickMatching()
  revalidatePath("/workspace", "layout")
  return { saved: true }
}

export async function assignStaffRole(
  _state: WorkflowResult,
  data: FormData
): Promise<WorkflowResult> {
  const { t } = await getTranslator()
  const { viewer } = await readViewer()
  const target = data.get("target")
  const role = data.get("role")
  const revision = positiveInteger(data.get("revision"))
  if (
    viewer?.role !== "Administrator" ||
    !isReportId(target) ||
    revision === null ||
    (role !== "Reporter" && role !== "Custodian" && role !== "Administrator")
  )
    return unavailable(t)
  if (target.toLowerCase() === viewer.id.toLowerCase())
    return {
      error: { message: t("errors.action.anotherAdministratorMustChangeYourRole") },
    }
  const limited = await staffLimit(viewer.id)
  if (limited) return limited

  try {
    const result = await runAssignStaffRole({
      actorId: viewer.id,
      target,
      role,
      revision,
    })
    if (result === "conflict")
      return {
        error: {
          message:
            t("errors.action.thisAccountSRoleChangedReloadBefore"),
        },
      }
    if (result !== "saved") return unavailable(t)
  } catch {
    return failed(t)
  }
  revalidatePath("/workspace", "layout")
  return { saved: true }
}

export async function changeInstantApproval(
  _state: WorkflowResult,
  data: FormData
): Promise<WorkflowResult> {
  const { t } = await getTranslator()
  const { viewer } = await readViewer()
  const id = data.get("id")
  if (viewer?.role !== "Administrator" || !isReportId(id)) return unavailable(t)
  const limited = await staffLimit(viewer.id)
  if (limited) return limited
  try {
    if ((await setInstantApproval(viewer.id, id, data.get("allowed") === "yes")) !== "saved")
      return unavailable(t)
  } catch {
    return failed(t)
  }
  revalidatePath("/workspace/admin/categories")
  return { saved: true }
}

export async function manageTaxonomy(
  _state: WorkflowResult,
  data: FormData
): Promise<WorkflowResult> {
  const { t } = await getTranslator()
  const { viewer } = await readViewer()
  const kind = data.get("kind")
  const id = data.get("id")
  const command = data.get("command")
  if (
    viewer?.role !== "Administrator" ||
    !isReportId(id) ||
    (kind !== "categories" && kind !== "zones") ||
    (command !== "create" && command !== "rename" && command !== "retire")
  )
    return unavailable(t)
  const name = formText(data, "name")
  if (
    command !== "retire" &&
    (!name || name.length > 45 || name.includes("\u0000"))
  )
    return invalidField(t, "name", t("errors.action.enterANameUpTo45Characters"))
  const limited = await staffLimit(viewer.id)
  if (limited) return limited

  try {
    const result = await runManageTaxonomy({
      actorId: viewer.id,
      kind,
      id,
      command,
      name,
    })
    if (result === "duplicate")
      return invalidField(t, "name", t("errors.action.thatNameAlreadyExists"))
    if (result !== "saved") return unavailable(t)
  } catch {
    return failed(t)
  }
  revalidatePath("/workspace", "layout")
  return { saved: true }
}
