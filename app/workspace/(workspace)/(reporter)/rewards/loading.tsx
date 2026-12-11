"use client"

import { useTranslator } from "@/lib/i18n/client"
import { Feedback } from "@/components/workspace/ui"

export default function RewardsLoading() {
  const { t } = useTranslator()
  return <Feedback tone="loading" title={t("rewards.loadingYourImpact")} />
}
