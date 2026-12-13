"use server"

import { readViewer } from "@/lib/auth/viewer"
import { getTranslator } from "@/lib/i18n/server"
import { consumeRateLimit } from "@/lib/rate-limit"
import { rateLimitMessage } from "@/lib/rate-limit-policy"
import { isReportId } from "@/lib/reports/validation"
import { isRewardDecision, type AdminRewardResult } from "@/lib/rewards/admin-model"
import { runAdminRewardDecision } from "@/lib/rewards/admin-repository"
import { revalidatePath } from "next/cache"

export async function reviewReturnReward(_previous: AdminRewardResult, form: FormData): Promise<AdminRewardResult> {
  const { t } = await getTranslator()
  const { viewer } = await readViewer()
  const ids = form.getAll("handover")
  const choices = form.getAll("decision")
  const handover = ids[0]
  const decision = choices[0]
  if (viewer?.role !== "Administrator" || ids.length !== 1 || choices.length !== 1 ||
      !isReportId(handover) || !isRewardDecision(decision))
    return { message: t("rewardAdmin.unavailable") }

  try {
    const limit = await consumeRateLimit(viewer.id, "staff_decision")
    if (!limit.ok) return { message: rateLimitMessage(limit.retryAfterSeconds, t) }
    const status = await runAdminRewardDecision(viewer.id, handover, decision)
    if (status === "conflict") return { message: t("rewardAdmin.conflict") }
    if (status !== "saved") return { message: t("rewardAdmin.unavailable") }
  } catch {
    return { message: t("rewardAdmin.saveFailed") }
  }
  for (const path of ["/workspace/admin/rewards", "/workspace/admin/audit", "/workspace/dashboard", "/workspace/rewards"])
    revalidatePath(path)
  return { saved: true, message: t("rewardAdmin.saved") }
}
