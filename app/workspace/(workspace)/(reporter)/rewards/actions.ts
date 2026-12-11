"use server"

import { getTranslator } from "@/lib/i18n/server"
import { revalidatePath } from "next/cache"
import { requireViewer } from "@/lib/auth/viewer"
import { setLeaderboardParticipation } from "@/lib/rewards/repository"
import type { ParticipationResult } from "@/components/workspace/rewards-participation"

export async function changeParticipation(
  _previous: ParticipationResult,
  form: FormData
): Promise<ParticipationResult> {
  const { t } = await getTranslator()
  await requireViewer("/workspace/rewards", "Reporter")
  const choices = form.getAll("participation")
  const value = choices[0]
  if (choices.length !== 1 || (value !== "join" && value !== "leave")) {
    return { ok: false, message: t("errors.action.chooseWhetherToJoinOrLeaveThe") }
  }
  const saved = await setLeaderboardParticipation(value === "join")
  revalidatePath("/workspace/rewards")
  if (!saved)
    return {
      ok: false,
      message: t("errors.action.theBoardIsNotAvailableForThis"),
    }
  return {
    ok: true,
    message:
      value === "join"
        ? t("errors.action.youJoinedTheCampusBoard")
        : t("errors.action.youLeftTheCampusBoard"),
  }
}
