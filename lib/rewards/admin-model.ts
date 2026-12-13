export const rewardStatuses = ["active", "disputed", "reversed"] as const
export type RewardStatus = (typeof rewardStatuses)[number]
export const rewardDecisions = ["dispute", "restore", "reverse"] as const
export type RewardDecision = (typeof rewardDecisions)[number]

export function isRewardStatus(value: unknown): value is RewardStatus {
  return rewardStatuses.some((status) => value === status)
}
export function isRewardDecision(value: unknown): value is RewardDecision {
  return rewardDecisions.some((decision) => value === decision)
}
export function rewardDecisionsFor(status: RewardStatus): RewardDecision[] {
  return status === "active" ? ["dispute"] : status === "disputed" ? ["restore", "reverse"] : []
}

export type AdminReward = {
  id: string
  title: string | null
  at: string
  points: number
  status: RewardStatus
  canReview: boolean
}
export type AdminRewardSummary = Record<RewardStatus, number> & { enabled: boolean }
export type AdminRewardResult = { message?: string; saved?: boolean }
