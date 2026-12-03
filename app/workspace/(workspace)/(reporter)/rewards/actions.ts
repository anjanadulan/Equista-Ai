"use server"

import { revalidatePath } from "next/cache"
import { requireViewer } from "@/lib/auth/viewer"
import { setLeaderboardParticipation } from "@/lib/rewards/repository"
import type { ParticipationResult } from "@/components/workspace/rewards-participation"

export async function changeParticipation(
  _previous: ParticipationResult,
  form: FormData
): Promise<ParticipationResult> {
  await requireViewer("/workspace/rewards", "Reporter")
  const choices = form.getAll("participation")
  const value = choices[0]
  if (choices.length !== 1 || (value !== "join" && value !== "leave")) {
    return { ok: false, message: "Choose whether to join or leave the board." }
  }
  const saved = await setLeaderboardParticipation(value === "join")
  revalidatePath("/workspace/rewards")
  if (!saved)
    return {
      ok: false,
      message: "The board is not available for this account.",
    }
  return {
    ok: true,
    message:
      value === "join"
        ? "You joined the campus board."
        : "You left the campus board.",
  }
}
