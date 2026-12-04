"use server"

import { revalidatePath } from "next/cache"
import { readViewer } from "@/lib/auth/viewer"
import { formText, invalidField, unavailable } from "@/lib/claims/model"
import type { WorkflowResult } from "@/lib/claims/model"
import { getDatabase } from "@/lib/db"
import { consumeRateLimit } from "@/lib/rate-limit"
import { rateLimitMessage } from "@/lib/rate-limit-policy"
import { isReportId, positiveInteger } from "@/lib/reports/validation"

function failed(): WorkflowResult {
  return { error: { message: "Couldn’t save the change. Try again." } }
}

async function staffLimit(actorId: string): Promise<WorkflowResult | null> {
  const limit = await consumeRateLimit(actorId, "staff_decision")
  if (limit.ok) return null
  return { error: { message: rateLimitMessage(limit.retryAfterSeconds) } }
}

export async function moderateReport(
  _state: WorkflowResult,
  data: FormData
): Promise<WorkflowResult> {
  const { viewer } = await readViewer()
  const id = data.get("id")
  const hidden = data.get("hidden")
  const revision = positiveInteger(data.get("revision"))
  if (
    viewer?.role !== "Custodian" ||
    !isReportId(id) ||
    revision === null ||
    (hidden !== "hide" && hidden !== "restore")
  )
    return unavailable()
  const reason = formText(data, "reason")
  if (!reason || reason.length > 320 || reason.includes("\u0000"))
    return invalidField("reason", "Enter a reason up to 320 characters.")
  const limited = await staffLimit(viewer.id)
  if (limited) return limited

  try {
    const sql = getDatabase()
    const [row] = await sql`
      SELECT equista.moderate_report(${viewer.id}, ${id}, ${hidden === "hide"}, ${reason}, ${revision}) AS result
    `
    if (row.result === "conflict")
      return {
        error: {
          message: "Listing visibility changed. Reload and review the listing.",
        },
      }
    if (row.result !== "saved") return unavailable()
  } catch {
    return failed()
  }
  revalidatePath("/workspace", "layout")
  return { saved: true }
}

export async function assignStaffRole(
  _state: WorkflowResult,
  data: FormData
): Promise<WorkflowResult> {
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
    return unavailable()
  if (target.toLowerCase() === viewer.id.toLowerCase())
    return {
      error: { message: "Another administrator must change your role." },
    }
  const limited = await staffLimit(viewer.id)
  if (limited) return limited

  try {
    const sql = getDatabase()
    const [row] =
      await sql`SELECT equista.assign_staff_role(${viewer.id}, ${target}, ${role}, ${revision}) AS result`
    if (row.result === "conflict")
      return {
        error: {
          message:
            "This account’s role changed. Reload before assigning a role.",
        },
      }
    if (row.result !== "saved") return unavailable()
  } catch {
    return failed()
  }
  revalidatePath("/workspace", "layout")
  return { saved: true }
}

export async function manageTaxonomy(
  _state: WorkflowResult,
  data: FormData
): Promise<WorkflowResult> {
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
    return unavailable()
  const name = formText(data, "name")
  if (
    command !== "retire" &&
    (!name || name.length > 45 || name.includes("\u0000"))
  )
    return invalidField("name", "Enter a name up to 45 characters.")
  const limited = await staffLimit(viewer.id)
  if (limited) return limited

  try {
    const sql = getDatabase()
    const [row] = await sql`
      SELECT equista.manage_taxonomy(${viewer.id}, ${kind}, ${id}, ${command}, ${name}) AS result
    `
    if (row.result === "duplicate")
      return invalidField("name", "That name already exists.")
    if (row.result !== "saved") return unavailable()
  } catch {
    return failed()
  }
  revalidatePath("/workspace", "layout")
  return { saved: true }
}
