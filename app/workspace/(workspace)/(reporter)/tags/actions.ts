"use server"

import { getTranslator } from "@/lib/i18n/server"
import { rateLimitMessage } from "@/lib/rate-limit-policy"
import { revalidatePath } from "next/cache"
import { redirect } from "next/navigation"
import { requireViewer } from "@/lib/auth/viewer"
import { formText } from "@/lib/claims/model"
import { consumeRateLimit } from "@/lib/rate-limit"
import { isReportId } from "@/lib/reports/validation"
import { stripFinderContact } from "@/lib/tags/input"
import { deactivateTag, registerTag, tagsPath, type TagActionState } from "@/lib/tags/repository"

export async function saveTag(_: TagActionState, data: FormData): Promise<TagActionState> {
  const { t } = await getTranslator()
  const actor = await requireViewer(tagsPath)
  const operation = formText(data, "operation")
  const id = formText(data, "id")
  if (operation === "deactivate") {
    if (!isReportId(id) || !(await deactivateTag(actor.id, id))) {
      return { error: t("errors.action.thisTagIsUnavailable") }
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
      return { error: t("errors.action.enterALabelUpTo90Characters") }
    if (!isReportId(categoryId)) return { error: t("errors.action.chooseACategory") }
    if (note.length > 1200 || note.includes("\0")) return { error: t("errors.action.useUpTo1200CharactersFor") }
  } else if (operation !== "replace" || !isReportId(id)) {
    return { error: t("errors.action.thisTagIsUnavailable") }
  }

  const limit = await consumeRateLimit(actor.id, "tag_create")
  if (!limit.ok) return { error: rateLimitMessage(limit.retryAfterSeconds, t) }
  let saved
  try {
    saved = await registerTag(actor.id, operation === "replace" ? { replaces: id } : { label, categoryId, note })
  } catch (error) {
    console.error("Tag save failed", error)
    return { error: t("errors.action.theTagCouldNotBeSavedCheck") }
  }
  if (saved.result === "category") return { error: t("errors.action.chooseAnAvailableCategory") }
  if (saved.result !== "saved") return { error: t("errors.action.thisTagIsUnavailable") }
  revalidatePath(tagsPath)
  redirect(`${tagsPath}/${saved.id}/print`)
}
