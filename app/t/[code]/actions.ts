"use server"

import { revalidatePath } from "next/cache"
import { requireViewer } from "@/lib/auth/viewer"
import { formText } from "@/lib/claims/model"
import { consumeRateLimit } from "@/lib/rate-limit"
import { rateLimitMessage } from "@/lib/rate-limit-policy"
import { isReportId, parseCampusTime } from "@/lib/reports/validation"
import { normalizeTagCode, stripFinderContact } from "@/lib/tags/input"
import { reportTagFound, tagsPath, type TagActionState } from "@/lib/tags/repository"

export async function submitTagFinding(
  codeInput: string, _: TagActionState, data: FormData
): Promise<TagActionState> {
  const code = normalizeTagCode(codeInput)
  if (!code) return { error: "This tag is no longer active." }
  const actor = await requireViewer("/t/" + code)
  const zoneId = formText(data, "zoneId")
  const eventAt = parseCampusTime(formText(data, "eventAt"))
  const custody = formText(data, "custody")
  const message = formText(data, "message")
  if (!isReportId(zoneId)) return { error: "Choose a campus zone." }
  if (!eventAt) return { error: "Enter a valid campus date and time in the past." }
  if (custody !== "desk" && custody !== "finder")
    return { error: "Choose who will keep the item." }
  if (message.length > 1000 || message.includes("\0"))
    return { error: "Use up to 1,000 characters for the message." }
  const limit = await consumeRateLimit(actor.id, "tag_found_report")
  if (!limit.ok) return { error: rateLimitMessage(limit.retryAfterSeconds) }

  let finding
  try {
    finding = await reportTagFound(actor.id, code, { zoneId, eventAt, custody, message: stripFinderContact(message) })
  } catch {
    return { error: "The report could not be confirmed. Check My reports before trying again." }
  }
  if (finding.result === "inactive") return { error: "This tag is no longer active." }
  if (finding.result === "own_tag") return { error: "You cannot report your own tag." }
  if (finding.result === "category") return { error: "The tag category has been retired. Report the item through My reports." }
  if (finding.result === "zone") return { error: "Choose an available campus zone." }
  if (finding.result !== "saved" && finding.result !== "duplicate")
    return { error: "This report could not be saved." }
  if (finding.result === "saved") {
    for (const path of [tagsPath, "/workspace/reports", "/workspace/search", "/workspace/inbox", "/workspace/dashboard"])
      revalidatePath(path)
  }
  return { saved: true, reportId: finding.reportId ?? undefined }
}
