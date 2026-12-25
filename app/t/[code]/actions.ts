"use server"

import { getTranslator } from "@/lib/i18n/server"
import { rateLimitMessage } from "@/lib/rate-limit-policy"
import { revalidatePath } from "next/cache"
import { requireViewer } from "@/lib/auth/viewer"
import { formText } from "@/lib/claims/model"
import { kickMatching } from "@/lib/matching/runner"
import { consumeRateLimit } from "@/lib/rate-limit"
import { kickSecondOpinion } from "@/lib/reports/second-opinion"
import { isReportId, parseCampusTime } from "@/lib/reports/validation"
import { normalizeTagCode, stripFinderContact } from "@/lib/tags/input"
import { reportTagFound, tagsPath, type TagActionState } from "@/lib/tags/repository"

export async function submitTagFinding(
  codeInput: string, _: TagActionState, data: FormData
): Promise<TagActionState> {
  const { t } = await getTranslator()
  const code = normalizeTagCode(codeInput)
  if (!code) return { error: t("errors.action.thisTagIsNoLongerActive") }
  const actor = await requireViewer("/t/" + code)
  const zoneId = formText(data, "zoneId")
  const eventAt = parseCampusTime(formText(data, "eventAt"))
  const custody = formText(data, "custody")
  const message = formText(data, "message")
  if (!isReportId(zoneId)) return { error: t("errors.action.chooseACampusZone") }
  if (!eventAt) return { error: t("errors.action.enterAValidCampusDateAndTime") }
  if (custody !== "desk" && custody !== "finder")
    return { error: t("errors.action.chooseWhoWillKeepTheItem") }
  if (message.length > 1000 || message.includes("\0"))
    return { error: t("errors.action.useUpTo1000CharactersFor") }
  const limit = await consumeRateLimit(actor.id, "tag_found_report")
  if (!limit.ok) return { error: rateLimitMessage(limit.retryAfterSeconds, t) }

  let finding
  try {
    finding = await reportTagFound(actor.id, code, { zoneId, eventAt, custody, message: stripFinderContact(message) })
  } catch {
    return { error: t("errors.action.theReportCouldNotBeConfirmedCheck") }
  }
  if (finding.result === "inactive") return { error: t("errors.action.thisTagIsNoLongerActive") }
  if (finding.result === "own_tag") return { error: t("errors.action.youCannotReportYourOwnTag") }
  if (finding.result === "category") return { error: t("errors.action.theTagCategoryHasBeenRetiredReport") }
  if (finding.result === "zone") return { error: t("errors.action.chooseAnAvailableCampusZone") }
  if (finding.result !== "saved" && finding.result !== "duplicate")
    return { error: t("errors.action.thisReportCouldNotBeSaved") }
  if (finding.result === "saved") {
    kickMatching()
    if (finding.reportId) kickSecondOpinion(finding.reportId, 1, { title: finding.label, summary: "" })
    for (const path of [tagsPath, "/workspace/reports", "/workspace/search", "/workspace/inbox", "/workspace/dashboard"])
      revalidatePath(path)
  }
  return { saved: true, reportId: finding.reportId ?? undefined }
}
