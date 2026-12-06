"use server"

import { revalidatePath } from "next/cache"
import { redirect } from "next/navigation"
import { requireViewer } from "@/lib/auth/viewer"
import { formText } from "@/lib/claims/model"
import { consumeRateLimit } from "@/lib/rate-limit"
import { rateLimitMessage } from "@/lib/rate-limit-policy"
import { isReportId } from "@/lib/reports/validation"
import { stripFinderContact } from "@/lib/tags/input"
import { deactivateTag, registerTag, tagsPath, type TagActionState } from "@/lib/tags/repository"

export async function saveTag(_: TagActionState, data: FormData): Promise<TagActionState> {
  const actor = await requireViewer(tagsPath)
  const operation = formText(data, "operation")
  const id = formText(data, "id")
  if (operation === "deactivate") {
    if (!isReportId(id) || !(await deactivateTag(actor.id, id))) {
      return { error: "This tag is unavailable." }
    }
    revalidatePath(tagsPath)
    return { saved: true }
  }

  const label = formText(data, "label")
  const note = formText(data, "note")
  const categoryId = formText(data, "categoryId")
  if (operation === "create") {
    if (!label || label.length > 90 || label.includes("\0") || stripFinderContact(label) !== label ||
        /(?:https?:\/\/|www\.)/i.test(label))
      return { error: "Enter a label up to 90 characters without links or contact details." }
    if (!isReportId(categoryId)) return { error: "Choose a category." }
    if (note.length > 1200 || note.includes("\0")) return { error: "Use up to 1,200 characters for the private note." }
  } else if (operation !== "replace" || !isReportId(id)) {
    return { error: "This tag is unavailable." }
  }

  const limit = await consumeRateLimit(actor.id, "tag_create")
  if (!limit.ok) return { error: rateLimitMessage(limit.retryAfterSeconds) }
  let saved
  try {
    saved = await registerTag(actor.id, operation === "replace" ? { replaces: id } : { label, categoryId, note })
  } catch {
    return { error: "The tag could not be saved. Check My tags before trying again." }
  }
  if (saved.result === "category") return { error: "Choose an available category." }
  if (saved.result !== "saved") return { error: "This tag is unavailable." }
  revalidatePath(tagsPath)
  redirect(`${tagsPath}/${saved.id}/print`)
}
