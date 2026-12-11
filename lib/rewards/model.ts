export type RewardBadge = "First Return" | "Campus Helper"

export type RewardsDashboard =
  | { enabled: false }
  | {
      enabled: true
      points: number
      returns: number
      month: string
      badges: { name: RewardBadge; target: number; earned: boolean }[]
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
