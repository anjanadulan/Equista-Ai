import { getTranslator } from "@/lib/i18n/server"
import { RewardsScreen } from "@/components/workspace/rewards"
import { requireViewer } from "@/lib/auth/viewer"
import { getRewardsDashboard } from "@/lib/rewards/repository"
import { changeParticipation } from "./actions"

export default async function Page() {
  await requireViewer("/workspace/rewards", "Reporter")
  return (
    <RewardsScreen
      translator={await getTranslator()}
      rewards={await getRewardsDashboard()}
      changeParticipation={changeParticipation}
    />
  )
}
