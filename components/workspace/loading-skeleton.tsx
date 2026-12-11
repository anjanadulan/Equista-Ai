"use client"

import { Skeleton } from "@/components/ui/skeleton"
import { useTranslator } from "@/lib/i18n/client"

const rows = [0, 1, 2, 3]

export function WorkspaceLoading({
  view,
}: {
  view: "search" | "reports" | "claims"
}) {
  const { t } = useTranslator()
  return (
    <div className="grid gap-5" role="status">
      <span className="eq-sr-only">{t("common.loading")}</span>
      <div className="eq-page-heading" aria-hidden="true">
        <div className="grid w-full gap-2">
          <Skeleton className="h-[var(--text-display)] w-52 max-w-full" />
          <Skeleton className="h-[var(--text-body)] w-80 max-w-full" />
        </div>
        {view !== "claims" && <Skeleton className="h-10 w-32 shrink-0" />}
      </div>
      {view === "search" ? (
        <SearchPlaceholder />
      ) : (
        <RowPlaceholder reports={view === "reports"} />
      )}
    </div>
  )
}

function SearchPlaceholder() {
  return (
    <div className="grid gap-5" aria-hidden="true">
      <div className="eq-panel">
        <div className="eq-filters">
          {rows.map((row) => (
            <div key={row} className="eq-field">
              <Skeleton className="h-3 w-20" />
              <Skeleton className="h-10" />
            </div>
          ))}
        </div>
        <div className="eq-form-actions">
          <Skeleton className="h-10 w-24" />
        </div>
      </div>
      <div>
        <div className="eq-section-title">
          <Skeleton className="h-5 w-36" />
        </div>
        <div className="eq-gallery">
          {rows.map((row) => (
            <div key={row} className="eq-item-card">
              <Skeleton className="aspect-[1.28] rounded-lg" />
              <div className="eq-item-copy grid gap-2">
                <Skeleton className="h-3 w-16" />
                <Skeleton className="h-5 w-3/4" />
                <Skeleton className="h-3 w-1/2" />
                <Skeleton className="h-3 w-1/2" />
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}

function RowPlaceholder({ reports }: { reports: boolean }) {
  return (
    <div className="grid gap-4" aria-hidden="true">
      <div className="eq-segmented">
        {Array.from({ length: reports ? 3 : 6 }, (_, index) => (
          <Skeleton key={index} className="h-9 w-20" />
        ))}
      </div>
      <div className="eq-list">
        {rows.map((row) => (
          <div className="eq-row" key={row}>
            <Skeleton className="h-10 w-10 shrink-0" />
            <div className="grid min-w-0 flex-1 gap-2">
              <Skeleton className="h-4 w-36 max-w-full" />
              <Skeleton className="h-3 w-52 max-w-full" />
            </div>
            <div className="eq-tags">
              {reports && (
                <Skeleton className="h-6 w-12 rounded-[var(--radius-full)]" />
              )}
              <Skeleton className="h-6 w-16 rounded-[var(--radius-full)]" />
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}
