"use server"

import { revalidatePath } from "next/cache"
import { saveReport } from "@/app/workspace/(workspace)/(reporter)/reports/actions"
import { readViewer } from "@/lib/auth/viewer"
import { formText, invalidField, unavailable, type WorkflowResult } from "@/lib/claims/model"
import { getDatabase } from "@/lib/db"
import { consumeRateLimit } from "@/lib/rate-limit"
import { rateLimitMessage } from "@/lib/rate-limit-policy"
import type { ReportResult } from "@/lib/reports/model"
import { isReportId } from "@/lib/reports/validation"

export async function logDeskItem(data: FormData): Promise<ReportResult> {
  const result = await saveReport(data, true)
  if (result.ok) revalidatePath("/workspace/desk")
  return result
}

export async function recordDeskEvent(
  _state: WorkflowResult,
  data: FormData
): Promise<WorkflowResult> {
  const { viewer } = await readViewer()
  const id = data.get("id")
  const event = data.get("event")
  if (viewer?.role !== "Custodian" || !isReportId(id)
    || (event !== "moved" && event !== "disposed" && event !== "donated"))
    return unavailable()
  const location = event === "moved" ? formText(data, "locationId") : null
  if (event === "moved" && !isReportId(location))
    return invalidField("locationId", "Choose an active storage location.")
  const note = formText(data, "note")
  if (note.length > 1200 || note.includes("\u0000") || (event !== "moved" && !note))
    return invalidField("note", event === "moved" ? "Use up to 1,200 characters." : "Enter a reason up to 1,200 characters.")
  const limit = await consumeRateLimit(viewer.id, "desk_custody")
  if (!limit.ok) return { error: { message: rateLimitMessage(limit.retryAfterSeconds) } }

  let result: string
  try {
    const sql = getDatabase()
    const [row] = await sql`
      SELECT equista.record_desk_event(${viewer.id}, ${id}, ${event}, ${location}, ${note}) AS result
    `
    result = row.result
  } catch {
    return { error: { message: "The custody change could not be confirmed. Reload before retrying." } }
  }
  if (result === "desk_location") return invalidField("locationId", "Choose an active storage location.")
  if (result === "independent_staff") return { error: { message: "A different custodian must record the disposal." } }
  if (result === "not_due") return { error: { message: "This item has not yet reached its disposal date." } }
  if (result === "active_claim") return { error: { message: "A pending or approved claim must be resolved before disposal." } }
  if (result !== "saved") return unavailable()
  revalidatePath("/workspace/desk")
  revalidatePath("/workspace/desk/items/" + id)
  revalidatePath("/workspace/reports")
  revalidatePath("/workspace/reports/" + id)
  revalidatePath("/workspace/search")
  revalidatePath("/workspace/search/" + id)
  revalidatePath("/workspace/admin/audit")
  return { saved: true }
}

export async function manageDeskLocation(
  _state: WorkflowResult,
  data: FormData
): Promise<WorkflowResult> {
  const { viewer } = await readViewer()
  const id = data.get("id")
  const action = data.get("operation")
  if ((viewer?.role !== "Custodian" && viewer?.role !== "Administrator") || !isReportId(id)
    || (action !== "add" && action !== "rename" && action !== "retire"))
    return unavailable()
  const name = formText(data, "name")
  if (action !== "retire" && (!name || name.length > 100 || name.includes("\u0000")))
    return invalidField("name", "Enter a storage name up to 100 characters.")
  const limit = await consumeRateLimit(viewer.id, "desk_custody")
  if (!limit.ok) return { error: { message: rateLimitMessage(limit.retryAfterSeconds) } }
  try {
    const sql = getDatabase()
    const [row] = await sql`
      SELECT equista.manage_desk_location(${viewer.id}, ${id}, ${action}, ${name}) AS result
    `
    if (row.result === "duplicate") return invalidField("name", "An active location already has that name.")
    if (row.result !== "saved") return unavailable()
  } catch {
    return { error: { message: "The storage change could not be confirmed. Reload before retrying." } }
  }
  revalidatePath("/workspace/desk")
  revalidatePath("/workspace/desk/new")
  revalidatePath("/workspace/desk/locations")
  revalidatePath("/workspace/desk/items/[id]", "page")
  return { saved: true }
}
