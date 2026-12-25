"use client"

import { PageLoading } from "@/components/workspace/page-loading"
import { useTranslator } from "@/lib/i18n/client"

export default function RewardsLoading() {
  const { t } = useTranslator()
  return <PageLoading view="rewards" label={t("rewards.loadingYourImpact")} />
}
