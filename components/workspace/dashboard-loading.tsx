"use client"

import { Skeleton } from "@/components/ui/skeleton"
import { useTranslator } from "@/lib/i18n/client"

const stats = [0, 1, 2]
const recent = [0, 1, 2]

/** Shaped like DashboardLayout: hero, three stat tiles and a content block, with the week and recent items alongside. */
export function DashboardLoading() {
  const { t } = useTranslator()
  return (
    <div role="status">
      <span className="eq-sr-only">{t("common.loading")}</span>
      <div className="eq-dashboard" aria-hidden>
        <div className="eq-dashboard-primary">
          <Skeleton className="h-[248px] rounded-[var(--radius-3xl)]" />
          <div className="grid gap-3">
            <Skeleton className="h-6 w-48" />
            <div className="eq-dashboard-stats">
              {stats.map((index) => (
                <Skeleton key={index} className="h-36 rounded-[var(--radius-2xl)]" />
              ))}
            </div>
          </div>
          <Skeleton className="h-56 rounded-[var(--radius-2xl)]" />
        </div>
        <div className="eq-dashboard-side">
          <Skeleton className="h-40 rounded-[var(--radius-2xl)]" />
          <div className="grid gap-3">
            <Skeleton className="h-6 w-40" />
            {recent.map((index) => (
              <div key={index} className="flex items-center gap-3">
                <Skeleton className="size-16 shrink-0 rounded-xl" />
                <div className="grid w-full gap-2">
                  <Skeleton className="h-4 w-3/4" />
                  <Skeleton className="h-3 w-1/2" />
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  )
}
