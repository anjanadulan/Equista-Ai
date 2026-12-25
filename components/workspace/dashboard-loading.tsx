"use client"

import { Skeleton } from "@/components/ui/skeleton"
import { useTranslator } from "@/lib/i18n/client"

const pair = [0, 1]
const rows = [0, 1, 2]

/** Shaped like the home screens: a heading, the main choices, then two lists. */
export function DashboardLoading() {
  const { t } = useTranslator()
  return (
    <div role="status">
      <span className="eq-sr-only">{t("common.loading")}</span>
      <div className="eq-home" aria-hidden>
        <div className="eq-home-start">
          <div className="grid gap-2">
            <Skeleton className="h-5 w-52 max-w-full" />
            <Skeleton className="h-10 w-80 max-w-full" />
          </div>
          <div className="eq-start-cards">
            {pair.map((index) => (
              <Skeleton key={index} className="h-52 rounded-none" />
            ))}
          </div>
        </div>
        <div className="eq-home-columns">
          {pair.map((column) => (
            <div key={column}>
              <div className="border-b pb-4"><Skeleton className="h-7 w-48" /></div>
              {rows.map((index) => (
                <div key={index} className="flex min-h-18 items-center gap-3.5 border-b">
                  <Skeleton className="size-10 shrink-0" />
                  <Skeleton className="h-4 w-3/5" />
                </div>
              ))}
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}
