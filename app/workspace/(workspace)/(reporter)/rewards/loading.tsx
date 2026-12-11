"use client"

import { useTranslator } from "@/lib/i18n/client"
import { Skeleton } from "@/components/ui/skeleton"
import styles from "@/components/workspace/rewards.module.css"

// Mirrors the rewards layout (hero, badges, leaderboard) so the page does not jump on load.
export default function RewardsLoading() {
  const { t } = useTranslator()
  return (
    <div className="grid gap-5" role="status" aria-busy="true">
      <span className="eq-sr-only">{t("rewards.loadingYourImpact")}</span>
      <div className="eq-page-heading" aria-hidden="true">
        <div className="grid w-full gap-2">
          <Skeleton className="h-[var(--text-display)] w-64 max-w-full" />
          <Skeleton className="h-[var(--text-body)] w-96 max-w-full" />
        </div>
      </div>
      <div className={styles.hero} aria-hidden="true">
        <Skeleton className="min-h-[230px] rounded-[var(--radius-3xl)]" />
        <Skeleton className="min-h-[230px] rounded-[var(--radius-3xl)]" />
      </div>
      <div className={styles.badgeGrid} aria-hidden="true">
        {Array.from({ length: 7 }, (_, i) => <Skeleton key={i} className="h-[190px] rounded-[var(--radius-3xl)]" />)}
      </div>
      <div className="eq-detail-columns" aria-hidden="true">
        <Skeleton className="h-40 rounded-[var(--radius-3xl)]" />
        <Skeleton className="h-40 rounded-[var(--radius-3xl)]" />
      </div>
    </div>
  )
}
