"use client"

import { Skeleton } from "@/components/ui/skeleton"
import { useTranslator } from "@/lib/i18n/client"
import "./operations.css"
import "./analytics.css"

export function OperationsLoading({ view }: { view: "claims" | "staff" | "desk" | "tags" | "analytics" }) {
  const { t } = useTranslator()
  return (
    <div className="grid gap-4" role="status">
      <span className="eq-sr-only">{t("common.loading")}</span>
      <div className="grid gap-4" aria-hidden="true">
        <div className="eq-page-heading">
          <div className="grid w-full gap-2">
            <Skeleton className="h-[var(--text-display)] w-48 max-w-full" />
            {view !== "tags" && <Skeleton className="h-4 w-72 max-w-full" />}
          </div>
          {(view === "desk" || view === "analytics") && <Skeleton className="h-11 w-32 shrink-0 rounded-full" />}
        </div>
        {(view === "claims" || view === "desk") && (
          <div className="eq-operations-tabs">
            <div className="eq-segmented">
              {Array.from({ length: view === "claims" ? 6 : 3 }, (_, index) => (
                <Skeleton key={index} className="h-10 w-20 rounded-full" />
              ))}
            </div>
          </div>
        )}
        {(view === "tags" || view === "desk" || view === "analytics") && (
          <div className={view === "tags" ? "eq-panel eq-form-panel" : "eq-panel eq-operations-card"}>
            <div className="grid gap-3 sm:grid-cols-2">
              <Skeleton className="h-11 rounded-xl" />
              <Skeleton className="h-11 rounded-xl" />
            </div>
          </div>
        )}
        {view === "analytics" ? (
          <>
            <div className="eq-analytics-kpis">
              {["lavender", "orange", "pink", "mint"].map((tone) => (
                <div className={`eq-pastel-card eq-stat-card eq-pastel-${tone}`} key={tone}>
                  <Skeleton className="h-10 w-10 rounded-full" />
                  <Skeleton className="h-4 w-20 max-w-full" />
                  <Skeleton className="h-3 w-24 max-w-full" />
                </div>
              ))}
            </div>
            <div className="eq-analytics-grid">
              {[0, 1].map((index) => <div className="eq-panel eq-analytics-panel" key={index}><Skeleton className="h-36 rounded-xl" /></div>)}
            </div>
          </>
        ) : (
          <div className="eq-operations-list">
            {[0, 1, 2].map((index) => (
              <div className="eq-panel eq-operations-card" key={index}>
                <div className="eq-operations-card-main">
                  <Skeleton className="h-14 w-14 shrink-0 rounded-2xl" />
                  <div className="grid min-w-0 flex-1 gap-2">
                    <Skeleton className="h-5 w-20 rounded-full" />
                    <Skeleton className="h-5 w-48 max-w-full" />
                    <Skeleton className="h-3 w-40 max-w-full" />
                  </div>
                </div>
                <Skeleton className="h-10 w-28 rounded-full" />
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}
