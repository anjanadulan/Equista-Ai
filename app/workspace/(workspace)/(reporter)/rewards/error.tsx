"use client"

import { useTranslator } from "@/lib/i18n/client"
import { Feedback } from "@/components/workspace/ui"

export default function RewardsError({ retry }: { retry: () => void }) {
  const { t } = useTranslator()
  return (
    <Feedback
      tone="error"
      title={t("rewards.weCouldnTLoadYourRewards")}
      detail={t("rewards.tryAgainToSeeYourPointsAnd")}
      action={{ label: t("rewards.tryAgain"), onClick: retry }}
    />
  )
}
