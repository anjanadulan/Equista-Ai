"use client"

import { Skeleton } from "@/components/ui/skeleton"
import { useTranslator } from "@/lib/i18n/client"
import styles from "./reporter-browsing.module.css"

const placeholders = [0, 1, 2, 3]

export function ReporterLoading({ view }: { view: "search" | "reports" | "detail" | "inbox" }) {
  const { t } = useTranslator()
  return (
    <div className={styles.loading} role="status">
      <span className="eq-sr-only">{t("common.loading")}</span>
      <div className={styles.loading} aria-hidden>
        <div className="eq-page-heading">
          <div className="grid w-full gap-2">
            <Skeleton className="h-10 w-56 max-w-full" />
            <Skeleton className="h-4 w-80 max-w-full" />
          </div>
          <Skeleton className="h-11 w-36 shrink-0 rounded-full" />
        </div>
        {view === "search" && (
          <>
            <div className={styles.loadingDesktop}>
              <div className={styles.filterShell}>
                <div className="eq-filters p-5">
                  {placeholders.map((index) => (
                    <div className="grid gap-2" key={index}>
                      <Skeleton className="h-3 w-20 max-w-full" />
                      <Skeleton className="h-12 rounded-full" />
                    </div>
                  ))}
                </div>
              </div>
            </div>
            <div className={styles.loadingMobile}><Skeleton className="h-11 w-44 rounded-full" /></div>
            <Skeleton className="h-6 w-36" />
            <div className={styles.gallery}>
              {placeholders.map((index) => (
                <div className={`eq-item-card ${styles.itemCard}`} key={index}>
                  <Skeleton className="aspect-[1.7] rounded-xl" />
                  <div className={styles.itemCopy}>
                    <Skeleton className="h-6 w-28 rounded-full" />
                    <Skeleton className="h-5 w-3/4" />
                    <Skeleton className="h-4 w-1/2" />
                  </div>
                </div>
              ))}
            </div>
          </>
        )}
        {view === "detail" && (
          <div className={styles.matchOverview}>
            <div className={`${styles.surface} grid gap-4 p-4`}>
              <Skeleton className="aspect-[2.15] rounded-xl" />
              <Skeleton className="h-7 w-2/3" />
              <Skeleton className="h-4 w-4/5" />
            </div>
            <div className={`${styles.surface} grid gap-4 p-5`}>
              <Skeleton className="h-6 w-1/2" />
              <Skeleton className="h-4 w-3/4" />
              <Skeleton className="h-11 w-32 rounded-full" />
            </div>
          </div>
        )}
        {(view === "reports" || view === "inbox") && (
          <>
            {view === "reports" && <Skeleton className="h-11 w-64 max-w-full rounded-full" />}
            <div className={styles.inboxList}>
              {placeholders.map((index) => (
                <div className={styles.inboxRow} key={index}>
                  <Skeleton className="size-14 rounded-xl" />
                  <div className="grid gap-2">
                    <Skeleton className="h-5 w-40 max-w-full" />
                    <Skeleton className="h-4 w-64 max-w-full" />
                    <Skeleton className="h-3 w-28 max-w-full" />
                  </div>
                  <Skeleton className="hidden h-8 w-20 rounded-full md:block" />
                </div>
              ))}
            </div>
          </>
        )}
      </div>
    </div>
  )
}
