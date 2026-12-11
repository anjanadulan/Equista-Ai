export type RewardBadge = "First Return" | "Campus Helper"

export const rewardLevelKeys = ["owlet", "scout", "guardian", "legend"] as const
export const rewardBadgeKeys = [
  "first_return", "trusted_finder", "campus_guardian", "speed_finder",
  "night_owl", "zone_hero", "owl_of_month",
] as const

export type RewardLevelKey = (typeof rewardLevelKeys)[number]
export type RewardBadgeKey = (typeof rewardBadgeKeys)[number]
export type RewardLevel = {
  key: RewardLevelKey
  nextKey: RewardLevelKey | null
  progress: number
  nextAt: number | null
}
export type EarnedRewardBadge = { key: RewardBadgeKey; earnedAt: string }
export type RewardThanks = { count: number; presets: Record<string, number> }
export type OwlOfTheMonth = { alias: string; count: number }

export type RewardsDashboard =
  | { enabled: false }
  | {
      enabled: true
      points: number
      returns: number
      month: string
      level?: RewardLevel
      badges?: EarnedRewardBadge[]
      thanksReceived?: RewardThanks
      owlOfMonth?: OwlOfTheMonth | null
      history: {
        kind: "return" | "reversal"
        points: number
        at: string
        status: "active" | "disputed" | "reversed"
      }[]
      optedIn: boolean
      alias: string | null
      boardVisible: boolean
      board: {
        rank: number
        alias: string
        points: number
        badge: RewardBadge
      }[]
      campus: { returns: number; target: number }
    }

function record(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null
}

function count(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0
}

function keyOf<K extends string>(value: unknown, keys: readonly K[]): value is K {
  return typeof value === "string" && keys.some((key) => key === value)
}

function parseLevel(value: unknown): RewardLevel | undefined {
  const level = record(value)
  if (!level || !keyOf(level.key, rewardLevelKeys) || !count(level.progress)) return
  const { key, next_key: nextKey, progress, next_at: nextAt } = level
  if (nextKey === null && nextAt === null && key === "legend")
    return { key, nextKey, progress, nextAt }
  if (keyOf(nextKey, rewardLevelKeys) && count(nextAt) && nextAt > 0)
    return { key, nextKey, progress, nextAt }
}

/** Input from the rewards SQL function. Ignore recognition fields before migration
 * and never return participant-only data to a viewer who hasn't opted in. */
export function parseRewardsDashboard(value: unknown): RewardsDashboard {
  const raw = record(value)
  if (raw?.enabled === false) return { enabled: false }
  if (!raw || raw.enabled !== true || !count(raw.points) || !count(raw.returns) ||
      typeof raw.month !== "string" || typeof raw.optedIn !== "boolean" ||
      typeof raw.boardVisible !== "boolean" || !Array.isArray(raw.history) ||
      !Array.isArray(raw.board) || !record(raw.campus))
    throw new Error("Invalid rewards dashboard response.")

  // These fields predate recognition and their schemas are unchanged.
  const base = {
    enabled: true as const,
    points: raw.points,
    returns: raw.returns,
    month: raw.month,
    history: raw.history as Extract<RewardsDashboard, { enabled: true }>["history"],
    optedIn: raw.optedIn,
    alias: typeof raw.alias === "string" ? raw.alias : null,
    boardVisible: raw.boardVisible,
    board: raw.board as Extract<RewardsDashboard, { enabled: true }>["board"],
    campus: raw.campus as Extract<RewardsDashboard, { enabled: true }>["campus"],
  }
  if (!base.optedIn) return base

  const level = parseLevel(raw.level)
  if (!level) return base
  const badges: EarnedRewardBadge[] = []
  if (Array.isArray(raw.badges)) {
    for (const entry of raw.badges) {
      const badge = record(entry)
      if (badge && keyOf(badge.key, rewardBadgeKeys) &&
          typeof badge.earned_at === "string" && Number.isFinite(Date.parse(badge.earned_at)))
        badges.push({ key: badge.key, earnedAt: badge.earned_at })
    }
  }
  const thanks = record(raw.thanks_received)
  const presets = Object.fromEntries(
    Object.entries(record(thanks?.presets) ?? {}).filter(
      (entry): entry is [string, number] => count(entry[1])
    )
  )
  const owl = record(raw.owl_of_month)
  return {
    ...base,
    level,
    badges,
    thanksReceived: { count: count(thanks?.count) ? thanks.count : 0, presets },
    owlOfMonth: owl && typeof owl.alias === "string" && count(owl.count)
      ? { alias: owl.alias, count: owl.count }
      : null,
  }
}
