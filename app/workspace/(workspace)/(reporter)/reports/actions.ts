"use server"

import { validationFeedback, validationMessage } from "@/lib/i18n/feedback"
import { getTranslator } from "@/lib/i18n/server"
import { rateLimitMessage } from "@/lib/rate-limit-policy"
import { revalidatePath } from "next/cache"

import { readViewer } from "@/lib/auth/viewer"
import { JINA_EMBEDDING_VERSION } from "@/lib/matching/model"
import { kickMatching } from "@/lib/matching/runner"
import { consumeRateLimit } from "@/lib/rate-limit"
import {
  cleanUnusedReportPhoto,
  photoSigningSecret,
  uploadReportPhoto,
} from "@/lib/reports/blob"
import type { Translator } from "@/lib/i18n/messages"
import type { ReportResult } from "@/lib/reports/model"
import { kickSecondOpinion } from "@/lib/reports/second-opinion"
import { normalizeReportPhoto } from "@/lib/reports/photo-image"
import {
  getOwnedReport,
  saveDeskIntake,
  saveReportWithMatchingConsent,
  transitionReport,
  type ReportSaveRow,
} from "@/lib/reports/repository"
import {
  isReportId,
  parseReportInput,
  positiveInteger,
} from "@/lib/reports/validation"

function reportWriteErrors(
  t: Translator["t"]
): Record<string, Extract<ReportResult, { ok: false }>["error"]> {
  return {
    unavailable: { message: t("errors.validation.thisReportIsUnavailable") },
    locked: {
      message: t("errors.validation.onlyOpenReportsWithoutAnApprovedClaim"),
    },
    stale: {
      message: t("errors.validation.thisReportChangedInAnotherSessionReload"),
    },
    kind: {
      message: t("errors.validation.theReportTypeCannotBeChangedAfter"),
      fields: { kind: t("errors.validation.keepTheOriginalReportType") },
    },
    category: {
      message: t("errors.validation.checkTheHighlightedFieldAndTryAgain"),
      fields: { categoryId: t("errors.validation.chooseAnAvailableCategory") },
    },
    zone: {
      message: t("errors.validation.checkTheHighlightedFieldAndTryAgain"),
      fields: { zoneId: t("errors.validation.chooseAnAvailableCampusZone") },
    },
    desk_location: {
      message: t("errors.validation.chooseAnActiveDeskStorageLocation"),
    },
    desk_custody: {
      message: t("errors.validation.thisItemIsHeldByCampusStaff"),
    },
    handed_in_by: { message: t("errors.validation.enterAHanderNameOrRoleUp") },
  }
}

function refreshReports(id: string) {
  revalidatePath("/workspace/reports")
  revalidatePath("/workspace/reports/" + id)
  revalidatePath("/workspace/reports/" + id + "/edit")
  revalidatePath("/workspace/reports/[id]/matches/[candidateId]", "page")
  revalidatePath("/workspace/inbox")
  revalidatePath("/workspace/search")
  revalidatePath("/workspace/search/" + id)
  revalidatePath("/workspace/dashboard")
}

function isConfirmedRollback(error: unknown) {
  if (
    !error ||
    typeof error !== "object" ||
    !("code" in error) ||
    typeof error.code !== "string"
  )
    return false
  return (
    /^(?:22|23)[A-Z\d]{3}$/.test(error.code) ||
    error.code === "40001" ||
    error.code === "40P01"
  )
}

export async function saveReport(
  data: FormData,
  asDesk = false
): Promise<ReportResult> {
  const translator = await getTranslator()
  const { t } = translator
  const writeErrors = reportWriteErrors(t)
  const { viewer } = await readViewer()
  if (!viewer || (asDesk && viewer.role !== "Custodian"))
    return { ok: false, error: writeErrors.unavailable }

  const parsed = parseReportInput(data, new Date(), { photoFirstFound: !asDesk && data.get("photoFirst") === "1" })
  if (!parsed.ok)
    return { ...parsed, error: validationFeedback(translator, parsed.error) }
  const {
    id,
    expectedRevision,
    kind,
    title,
    summary,
    details,
    categoryId,
    zoneId,
    eventAt,
    photoMode,
    photoMatchingApproved,
    file,
  } = parsed.value
  const location = data.get("locationId")
  const handerInput = data.get("handedInBy")
  const handedInBy = typeof handerInput === "string" ? handerInput.trim() : ""
  if (asDesk) {
    if (kind !== "Found" || expectedRevision !== null)
      return { ok: false, error: writeErrors.unavailable }
    if (!isReportId(location))
      return { ok: false, error: writeErrors.desk_location }
    if (handedInBy.length > 160 || handedInBy.includes("\u0000"))
      return { ok: false, error: writeErrors.handed_in_by }
  }
  const limit = await consumeRateLimit(
    viewer.id,
    expectedRevision === null ? "report_create" : "report_update"
  )
  if (!limit.ok)
    return {
      ok: false,
      error: { message: rateLimitMessage(limit.retryAfterSeconds, t) },
    }
  let uploaded: Awaited<ReturnType<typeof uploadReportPhoto>> | undefined

  if (file) {
    const photo = await consumeRateLimit(viewer.id, "photo_upload")
    if (!photo.ok)
      return {
        ok: false,
        error: { message: rateLimitMessage(photo.retryAfterSeconds, t) },
      }
    if (expectedRevision !== null) {
      const current = await getOwnedReport(viewer.id, id)
      if (!current) return { ok: false, error: writeErrors.unavailable }
      if (current.status !== "Open" || current.locked)
        return { ok: false, error: writeErrors.locked }
      if (current.revision !== expectedRevision)
        return { ok: false, error: writeErrors.stale }
    }
    if (!photoSigningSecret()) {
      return {
        ok: false,
        error: {
          message: t("errors.action.privatePhotoStorageIsUnavailable"),
          fields: {
            photo: t("errors.action.removeTheNewPhotoToSaveWithout"),
          },
        },
      }
    }
    let bytes: Buffer
    try {
      bytes = await normalizeReportPhoto(file)
    } catch (error) {
      return {
        ok: false,
        error: {
          message: t("errors.action.checkThePhotoAndTryAgain"),
          fields: {
            photo:
              error instanceof Error
                ? validationMessage(translator, error.message)
                : t("errors.action.chooseADifferentImage"),
          },
        },
      }
    }
    try {
      uploaded = await uploadReportPhoto(id, bytes)
    } catch {
      return {
        ok: false,
        error: {
          message: t("errors.action.thePhotoCouldNotBeUploaded"),
          fields: {
            photo: t("errors.action.tryAgainOrRemoveTheNewPhoto"),
          },
        },
      }
    }
  }

  let row: ReportSaveRow
  try {
    row = asDesk
      ? await saveDeskIntake({
          actorId: viewer.id,
          id,
          title,
          summary,
          details,
          categoryId,
          zoneId,
          eventAt,
          photoMode,
          photoKey: uploaded?.key ?? null,
          photoSize: uploaded?.size ?? null,
          photoMatchingApproved,
          embeddingVersion: JINA_EMBEDDING_VERSION,
          // Guarded by isReportId(location) above when asDesk is true.
          locationId: String(location),
          handedInBy,
        })
      : await saveReportWithMatchingConsent({
          actorId: viewer.id,
          id,
          expectedRevision,
          kind,
          title,
          summary,
          details,
          categoryId,
          zoneId,
          eventAt,
          photoMode,
          photoKey: uploaded?.key ?? null,
          photoSize: uploaded?.size ?? null,
          photoMatchingApproved,
          embeddingVersion: JINA_EMBEDDING_VERSION,
        })
  } catch (error) {
    if (uploaded && isConfirmedRollback(error))
      await cleanUnusedReportPhoto(uploaded.key)
    return {
      ok: false,
      error: {
        message: asDesk
          ? t("errors.action.theSaveCouldNotBeConfirmedCheck")
          : t("errors.action.theSaveCouldNotBeConfirmedCheck2"),
      },
    }
  }

  if (uploaded && !row.photo_used) await cleanUnusedReportPhoto(uploaded.key)
  if (row.result === "already_saved")
    return { ok: true, id, alreadySaved: true }
  if (row.result !== "saved")
    return {
      ok: false,
      error: writeErrors[row.result] ?? writeErrors.unavailable,
    }

  refreshReports(id)
  kickMatching()
  kickSecondOpinion(id, row.revision, { title, summary })
  return { ok: true, id }
}

export async function changeReportStatus(
  id: string,
  revision: string,
  status: "Closed" | "Cancelled"
): Promise<ReportResult> {
  const translator = await getTranslator()
  const { t } = translator
  const writeErrors = reportWriteErrors(t)
  const { viewer } = await readViewer()
  const expected = positiveInteger(revision)
  if (
    !viewer ||
    !isReportId(id) ||
    !expected ||
    (status !== "Closed" && status !== "Cancelled")
  ) {
    return { ok: false, error: writeErrors.unavailable }
  }
  const limit = await consumeRateLimit(viewer.id, "report_update")
  if (!limit.ok)
    return {
      ok: false,
      error: { message: rateLimitMessage(limit.retryAfterSeconds, t) },
    }
  try {
    const result = await transitionReport(viewer.id, id, expected, status)
    if (result !== "saved")
      return {
        ok: false,
        error: writeErrors[result] ?? writeErrors.unavailable,
      }
  } catch {
    return {
      ok: false,
      error: {
        message: t("errors.action.theStatusChangeCouldNotBeConfirmed"),
      },
    }
  }
  refreshReports(id)
  return { ok: true, id }
}
