"use client"

import { Skeleton } from "@/components/ui/skeleton"
import { useTranslator } from "@/lib/i18n/client"
import styles from "./page-loading.module.css"

const media = {
  none: null,
  icon: "size-10 shrink-0",
  photo: "h-16 w-20 shrink-0 sm:h-20 sm:w-26",
}

function Rows({ kind = "none", count = 5 }: { kind?: keyof typeof media; count?: number }) {
  return (
    <div className={styles.rows}>
      {Array.from({ length: count }, (_, index) => (
        <div key={index} className={styles.row}>
          {media[kind] && <Skeleton className={media[kind]} />}
          <div className={styles.copy}>
            <Skeleton className="h-4 w-56 max-w-full" />
            <Skeleton className="h-3 w-80 max-w-3/4" />
          </div>
        </div>
      ))}
    </div>
  )
}

function Heading({ action }: { action?: boolean }) {
  return (
    <div className={styles.head}>
      <div>
        <Skeleton className="h-10 w-64 max-w-full" />
        <Skeleton className="h-4 w-96 max-w-full" />
      </div>
      {action && <Skeleton className="h-11 w-36 shrink-0" />}
    </div>
  )
}

/** Placeholder with the outline of the page that is about to appear, so little moves. */
export function PageLoading({ view, label }: {
  view: "search" | "list" | "desk" | "people" | "split" | "analytics" | "rewards" | "detail"
  label?: string
}) {
  const { t } = useTranslator()
  const tabs = view === "search" || view === "list" || view === "desk" || view === "analytics"
  return (
    <div role="status" aria-busy="true">
      <span className="eq-sr-only">{label ?? t("common.loading")}</span>
      <div className={styles.page} aria-hidden>
        {view === "search" ? (
          <div className={styles.band}>
            <Heading />
            <Skeleton className="h-14 w-full" />
          </div>
        ) : <Heading action={view === "desk" || view === "analytics"} />}
        {tabs && (
          <div className={styles.tabs}>
            {[0, 1, 2].map((index) => <Skeleton key={index} className="h-5 w-16" />)}
          </div>
        )}
        {view === "analytics" && (
          <>
            <div className={styles.stats}>
              {[0, 1, 2, 3].map((index) => <Skeleton key={index} className="h-20" />)}
            </div>
            <Skeleton className="h-72" />
          </>
        )}
        {view === "detail" && (
          <div className={styles.columns} data-even>
            <Skeleton className="aspect-4/3 w-full" />
            <Rows count={4} />
          </div>
        )}
        {view === "rewards" && (
          <div className={styles.band}>
            <Skeleton className="h-5 w-24" />
            <Skeleton className="h-12 w-52 max-w-full" />
          </div>
        )}
        {(view === "split" || view === "rewards") && (
          <div className={styles.columns} data-even={view === "rewards" || undefined}>
            <Rows kind={view === "split" ? "icon" : "none"} />
            <Rows count={3} />
          </div>
        )}
        {(view === "search" || view === "desk" || view === "people") && <Rows kind="icon" count={7} />}
        {view === "list" && <Rows kind="photo" />}
      </div>
    </div>
  )
}
