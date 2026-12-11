"use client"

import { Feedback } from "@/components/workspace/ui"

export default function RewardsError({ retry }: { retry: () => void }) {
  return (
    <Feedback
      tone="error"
      title="We couldn't load your rewards"
      detail="Try again to see your points and current leaderboard setting."
      action={{ label: "Try again", onClick: retry }}
    />
  )
}
