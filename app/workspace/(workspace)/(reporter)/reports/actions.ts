"use server"

import { revalidatePath } from "next/cache"

import { readViewer } from "@/lib/auth/viewer"
import { getDatabase } from "@/lib/db"
import { JINA_EMBEDDING_VERSION } from "@/lib/matching/model"
import { consumeRateLimit } from "@/lib/rate-limit"
import { rateLimitMessage } from "@/lib/rate-limit-policy"
import {
  cleanUnusedReportPhoto,
  photoSigningSecret,
  uploadReportPhoto,
} from "@/lib/reports/blob"
import type { ReportResult } from "@/lib/reports/model"
import { normalizeReportPhoto } from "@/lib/reports/photo-image"
import { getOwnedReport } from "@/lib/reports/repository"
import {
  isReportId,
  parseReportInput,
  positiveInteger,
} from "@/lib/reports/validation"

const writeErrors: Record<
  string,
  Extract<ReportResult, { ok: false }>["error"]
> = {
  unavailable: { message: "This report is unavailable." },
  locked: {
    message: "Only open reports without an approved claim can be changed.",
  },
  stale: {
    message:
      "This report changed in another session. Reload before trying again.",
  },
  kind: {
    message: "The report type cannot be changed after creation.",
    fields: { kind: "Keep the original report type." },
  },
  category: {
    message: "Check the highlighted field and try again.",
    fields: { categoryId: "Choose an available category." },
  },
  zone: {
    message: "Check the highlighted field and try again.",
    fields: { zoneId: "Choose an available campus zone." },
  },
  desk_location: { message: "Choose an active desk storage location." },
  desk_custody: { message: "This item is held by campus staff. Record its outcome from Desk or the handover page." },
  handed_in_by: { message: "Enter a hander name or role up to 160 characters." },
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

export async function saveReport(data: FormData, asDesk = false): Promise<ReportResult> {
  const { viewer } = await readViewer()
  if (!viewer || (asDesk && viewer.role !== "Custodian"))
    return { ok: false, error: writeErrors.unavailable }

  const parsed = parseReportInput(data)
  if (!parsed.ok) return parsed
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
      error: { message: rateLimitMessage(limit.retryAfterSeconds) },
    }
  let uploaded: Awaited<ReturnType<typeof uploadReportPhoto>> | undefined

  if (file) {
    const photo = await consumeRateLimit(viewer.id, "photo_upload")
    if (!photo.ok)
      return {
        ok: false,
        error: { message: rateLimitMessage(photo.retryAfterSeconds) },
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
          message: "Private photo storage is unavailable.",
          fields: {
            photo:
              "Remove the new photo to save without it, or try again later.",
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
          message: "Check the photo and try again.",
          fields: {
            photo:
              error instanceof Error
                ? error.message
                : "Choose a different image.",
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
          message: "The photo could not be uploaded.",
          fields: {
            photo: "Try again, or remove the new photo to save without it.",
          },
        },
      }
    }
  }

  let row
  try {
    const sql = getDatabase()
    ;[row] = asDesk ? await sql`
      SELECT result, photo_used FROM equista.save_desk_intake(
        ${viewer.id}, ${id}, ${title}, ${summary}, ${details}, ${categoryId}, ${zoneId}, ${eventAt},
        ${photoMode}, ${uploaded?.key ?? null}, ${uploaded?.size ?? null},
        ${photoMatchingApproved}, ${JINA_EMBEDDING_VERSION}, ${location}, ${handedInBy}
      )
    ` : await sql`
      SELECT result, photo_used FROM equista.save_report_with_matching_consent(
        ${viewer.id}, ${id}, ${expectedRevision}, ${kind}, ${title}, ${summary}, ${details},
        ${categoryId}, ${zoneId}, ${eventAt}, ${photoMode}, ${uploaded?.key ?? null}, ${uploaded?.size ?? null},
        ${photoMatchingApproved}, ${JINA_EMBEDDING_VERSION}
      )
    `
  } catch (error) {
    if (uploaded && isConfirmedRollback(error))
      await cleanUnusedReportPhoto(uploaded.key)
    return {
      ok: false,
      error: {
        message:
          asDesk
            ? "The save could not be confirmed. Check Desk before retrying."
            : "The save could not be confirmed. Check My Reports before retrying.",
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
  return { ok: true, id }
}

export async function changeReportStatus(
  id: string,
  revision: string,
  status: "Closed" | "Cancelled"
): Promise<ReportResult> {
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
      error: { message: rateLimitMessage(limit.retryAfterSeconds) },
    }
  try {
    const sql = getDatabase()
    const [row] = await sql`
      SELECT equista.transition_report(${viewer.id}, ${id}, ${expected}, ${status}) AS result
    `
    if (row.result !== "saved")
      return {
        ok: false,
        error: writeErrors[row.result] ?? writeErrors.unavailable,
      }
  } catch {
    return {
      ok: false,
      error: {
        message:
          "The status change could not be confirmed. Reload before retrying.",
      },
    }
  }
  refreshReports(id)
  return { ok: true, id }
}
