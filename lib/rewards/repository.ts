import "server-only"

import { requireViewer } from "@/lib/auth/viewer"
import { getDatabase } from "@/lib/db"
import { parseRewardsDashboard, type RewardsDashboard } from "./model"

const route = "/workspace/rewards"

export async function getRewardsDashboard(): Promise<RewardsDashboard> {
  const viewer = await requireViewer(route, "Reporter")
  const sql = getDatabase()
  const [row] =
    await sql`SELECT equista.reward_dashboard(${viewer.id}) AS dashboard`
  if (!row?.dashboard) throw new Error("Unable to load rewards.")
  return parseRewardsDashboard(row.dashboard)
}

export async function setLeaderboardParticipation(
  optIn: boolean
): Promise<boolean> {
  const viewer = await requireViewer(route, "Reporter")
  if (typeof optIn !== "boolean") return false
  const sql = getDatabase()
  const [row] = await sql`
    SELECT equista.set_reward_participation(${viewer.id}, ${optIn}) AS saved
  `
  return row?.saved === true
}
