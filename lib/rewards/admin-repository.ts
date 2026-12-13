import "server-only"

import { getDatabase } from "@/lib/db"
import type { AdminReward, AdminRewardSummary, RewardDecision, RewardStatus } from "./admin-model"
import { adminRewardDecisionQuery, adminRewardListQuery, adminRewardSummaryQuery } from "./admin-queries"

const pageSize = 25

export async function listAdminRewards(actor: string, status: RewardStatus | null, page: number) {
  const sql = getDatabase()
  const [summaryRows, rows] = await sql.transaction([
    sql.query(adminRewardSummaryQuery, [actor]),
    sql.query(adminRewardListQuery, [actor, status, pageSize + 1, (page - 1) * pageSize]),
  ], { readOnly: true, isolationLevel: "RepeatableRead" })
  const summary = summaryRows[0] as AdminRewardSummary | undefined
  if (!summary) throw new Error("Rewards administration is unavailable.")
  return { summary, rewards: rows.slice(0, pageSize) as AdminReward[], hasMore: rows.length > pageSize }
}

export async function runAdminRewardDecision(actor: string, handover: string, decision: RewardDecision) {
  const sql = getDatabase()
  const [row] = await sql.query(adminRewardDecisionQuery, [actor, handover, decision])
  return row?.result as unknown
}
