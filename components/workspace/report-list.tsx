"use client"

import { displayValue } from "@/lib/i18n/labels"
import { useTranslator } from "@/lib/i18n/client"
import { FluidHover } from "@/components/ui/fluid-hover"
import { MotionList } from "@/components/ui/motion-list"
import { Input } from "@/components/ui/text-controls"
import { Tabs } from "@base-ui/react/tabs"
import {
  ArrowDownRightIcon,
  CalendarBlankIcon,
  CompassIcon,
  ListChecksIcon,
  MagnifyingGlassIcon,
  MapPinIcon,
  PlusIcon,
  SparkleIcon,
  WarningCircleIcon,
} from "@phosphor-icons/react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { startTransition, useEffect, useMemo, useState, type ReactNode } from "react"

import { readMatchingProgress } from "@/lib/matching/progress-actions"

import type { OwnedReportListItem, SafeListing } from "@/lib/reports/model"
import { cn } from "@/lib/utils"
import {
  ActionLink,
  Feedback,
  ItemArt,
  PageHeading,
  StatCard,
  Status,
  Tag,
} from "./ui"
import styles from "./report-list.module.css"
import { localizePhotoOnly } from "@/lib/reports/photo-first"

type KindFilter = "" | "Lost" | "Found"
type StatusFilter = "all" | "active" | "resolved"

/** Only status and category fields are needed for the art choice. */
function artListing(report: OwnedReportListItem): SafeListing {
  return {
    id: report.id,
    kind: report.kind,
    title: report.title,
    summary: report.summary,
    categoryId: report.categoryId,
    categoryName: report.categoryName,
    zoneId: "",
    zoneName: report.zoneName,
    eventDate: report.eventAt,
  }
}

function matchesStatus(report: OwnedReportListItem, status: StatusFilter) {
  if (status === "active") return report.status === "Open"
  if (status === "resolved") return report.status !== "Open"
  return true
}

function matchesQuery(report: OwnedReportListItem, query: string) {
  if (!query) return true
  return [report.title, report.summary, report.categoryName, report.zoneName].some(
    (text) => text.toLowerCase().includes(query)
  )
}

/**
 * While any open report is still waiting on matching, check on it every few
 * seconds (which also processes the queue) and refresh the list once it moves.
 */
function useRefreshWhileMatching(reports: OwnedReportListItem[]) {
  const router = useRouter()
  const waiting = reports.find(
    (report) =>
      report.status === "Open" &&
      !report.hidden &&
      (report.matchingState === "queued" || report.matchingState === "processing")
  )
  const waitingId = waiting?.id
  const waitingState = waiting?.matchingState
  useEffect(() => {
    if (!waitingId) return
    let ignore = false
    let timer: ReturnType<typeof setTimeout> | undefined
    let delay = 2000
    const startedAt = Date.now()
    async function tick() {
      if (ignore) return
      if (document.visibilityState !== "hidden") {
        const progress = await readMatchingProgress(waitingId!).catch(() => undefined)
        if (ignore) return
        if (progress !== undefined && progress?.state !== waitingState) {
          startTransition(() => router.refresh())
          return
        }
      }
      if (Date.now() - startedAt > 3 * 60 * 1000) return
      timer = setTimeout(() => void tick(), delay)
      delay = Math.min(delay * 1.5, 8000)
    }
    void tick()
    return () => {
      ignore = true
      clearTimeout(timer)
    }
  }, [router, waitingId, waitingState])
}

export function ReportsScreen({ reports }: { reports: OwnedReportListItem[] }) {
  useRefreshWhileMatching(reports)
  const translator = useTranslator()
  const { t, number } = translator
  const [kind, setKind] = useState<KindFilter>("")
  const [status, setStatus] = useState<StatusFilter>("all")
  const [search, setSearch] = useState("")
  const query = search.trim().toLowerCase()

  const stats = useMemo(
    () => ({
      open: reports.filter((report) => report.status === "Open").length,
      lost: reports.filter((report) => report.kind === "Lost").length,
      found: reports.filter((report) => report.kind === "Found").length,
      withMatches: reports.filter((report) => report.matchCount > 0).length,
    }),
    [reports]
  )

  // Status and search narrow every tab, so the tab counts describe what is on screen.
  const scoped = useMemo(
    () =>
      reports.filter(
        (report) => matchesStatus(report, status) && matchesQuery(report, query)
      ),
    [reports, status, query]
  )

  const visible = useMemo(
    () =>
      scoped
        .filter((report) => !kind || report.kind === kind)
        // Open reports first; the server already orders by newest.
        .sort(
          (a, b) =>
            Number(a.status !== "Open") - Number(b.status !== "Open")
        ),
    [scoped, kind]
  )

  const counts = {
    "": scoped.length,
    Lost: scoped.filter((report) => report.kind === "Lost").length,
    Found: scoped.filter((report) => report.kind === "Found").length,
  }

  const filtersActive = Boolean(query) || status !== "all"
  const clearFilters = () => {
    setSearch("")
    setStatus("all")
  }

  const statusChips: { value: StatusFilter; label: string }[] = [
    { value: "all", label: t("reports.allStatuses") },
    { value: "active", label: t("labels.active") },
    { value: "resolved", label: t("reports.resolved") },
  ]

  return (
    <div className={styles.dashboard}>
      <PageHeading
        title={t("reports.myReports")}
        detail={t("reports.trackTheLostAndFoundItemsYou")}
        action={
          <ActionLink href="/workspace/reports/new">
            <PlusIcon size={17} aria-hidden /> {t("reports.reportAnItem")}
          </ActionLink>
        }
      />

      {reports.length > 0 ? (
        <>
          <div className={styles.stats}>
            <StatCard
              tone="lavender"
              label={t("reports.dashboardOpenReports")}
              value={number(stats.open)}
              icon={<ListChecksIcon size={20} weight="duotone" />}
              caption={t("reports.captionOpenReports")}
            />
            <StatCard
              tone="pink"
              label={t("reports.dashboardLost")}
              value={number(stats.lost)}
              icon={<MagnifyingGlassIcon size={20} weight="duotone" />}
              caption={t("reports.captionLostReports")}
            />
            <StatCard
              tone="mint"
              label={t("reports.dashboardFound")}
              value={number(stats.found)}
              icon={<CompassIcon size={20} weight="duotone" />}
              caption={t("reports.captionFoundReports")}
            />
            <StatCard
              tone="orange"
              label={t("reports.dashboardWithMatches")}
              value={number(stats.withMatches)}
              icon={<SparkleIcon size={20} weight="duotone" />}
              caption={t("reports.captionWithMatches")}
            />
          </div>

          <div className={styles.toolbar}>
            <div className={styles.toolbarRow}>
              <div className={styles.search} role="search">
                <MagnifyingGlassIcon
                  className={styles.searchIcon}
                  size={18}
                  aria-hidden
                />
                <Input
                  type="search"
                  aria-label={t("reports.searchMyReports")}
                  placeholder={t("reports.searchMyReportsPlaceholder")}
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                />
              </div>
              <div
                className={styles.statusGroup}
                role="group"
                aria-label={t("reports.filterByStatus")}
              >
                {statusChips.map((chip) => (
                  <button
                    key={chip.value}
                    type="button"
                    className={styles.statusChip}
                    aria-pressed={status === chip.value}
                    onClick={() => setStatus(chip.value)}
                  >
                    {chip.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <Tabs.Root
            className={styles.tabs}
            value={kind}
            onValueChange={(value) => setKind(value as KindFilter)}
          >
            <FluidHover
              render={<Tabs.List aria-label={t("reports.filterByReportType")} />}
              className="eq-segmented"
              selector="[role=tab]"
              trackSelection
            >
              {(["", "Lost", "Found"] as const).map((value) => (
                <Tabs.Tab key={value || "all"} value={value}>
                  {value ? displayValue(translator, value) : t("reports.allReports")}
                  <span className={styles.count}>{number(counts[value])}</span>
                </Tabs.Tab>
              ))}
            </FluidHover>
            <Tabs.Panel value={kind}>
              <MotionList
                className={styles.grid}
                empty={
                  <div className={styles.empty}>
                    {filtersActive ? (
                      <Feedback
                        title={t("reports.noMatchingReports")}
                        detail={t("reports.noMatchingReportsDetail")}
                        action={{ label: t("reports.clearFilters"), onClick: clearFilters }}
                      />
                    ) : (
                      <Feedback
                        title={kind === "Lost" ? t("reports.noLostReports") : t("reports.noFoundReports")}
                        detail={t("reports.yourLostAndFoundReportsWillAppear")}
                        href="/workspace/reports/new"
                        linkLabel={t("reports.createAReport")}
                      />
                    )}
                  </div>
                }
              >
                {visible.map((report) => (
                  <ReportCard key={report.id} report={report} />
                ))}
              </MotionList>
            </Tabs.Panel>
          </Tabs.Root>
          {filtersActive && (
            <p className={styles.resultsNote} aria-live="polite">
              {t("reports.showingReports", {
                count: number(scoped.length),
                total: number(reports.length),
              })}
            </p>
          )}
        </>
      ) : (
        <Feedback
          title={t("reports.youHavenTReportedAnyItems")}
          detail={t("reports.yourLostAndFoundReportsWillAppear")}
          href="/workspace/reports/new"
          linkLabel={t("reports.createAReport")}
        />
      )}
    </div>
  )
}

function ReportCard({ report: stored }: { report: OwnedReportListItem }) {
  const translator = useTranslator()
  const { t } = translator
  const report = localizePhotoOnly(stored, t)
  const isLost = report.kind === "Lost"
  const isActive = report.status === "Open" && !report.hidden
  const dateText = translator.date(report.eventAt, {
    day: "numeric",
    month: "short",
    year: "numeric",
  })

  let matchPill: ReactNode = null
  if (isActive && report.matchCount > 0) {
    matchPill = (
      <span className={cn(styles.pill, styles.pillMatch)}>
        <SparkleIcon size={15} weight="fill" aria-hidden />
        {report.matchCount === 1
          ? t("reports.onePossibleMatch")
          : t("reports.possibleMatchesCount", { count: report.matchCount })}
      </span>
    )
  } else if (
    isActive &&
    (report.matchingState === "queued" || report.matchingState === "processing")
  ) {
    matchPill = (
      <span className={cn(styles.pill, styles.pillPending)}>
        {t("reports.findingMatches")}
      </span>
    )
  } else if (isActive && report.matchingState === "failed") {
    matchPill = (
      <span className={cn(styles.pill, styles.pillReview)}>
        <WarningCircleIcon size={15} aria-hidden />
        {t("reports.matchingNeedsReview")}
      </span>
    )
  }

  return (
    <Link
      href={"/workspace/reports/" + report.id}
      className={cn(styles.card, isLost ? styles.lost : styles.found)}
    >
      <div className={styles.media}>
        <ItemArt
          listing={artListing(report)}
          photo={
            report.hasPhoto
              ? { reportId: report.id, revision: report.revision }
              : null
          }
        />
      </div>
      <div className={styles.topRow}>
        <Tag tone={isLost ? "pink" : "mint"} className={styles.kindTag}>
          {displayValue(translator, report.kind)}
        </Tag>
        <Status>{report.status}</Status>
        {report.hidden && <Status tone="pink">{t("reports.hidden")}</Status>}
      </div>
      <h3 className={styles.title}>{report.title}</h3>
      {report.summary && <p className={styles.summary}>{report.summary}</p>}
      <div className={styles.meta}>
        <span>
          <MapPinIcon size={15} aria-hidden />
          {report.zoneName}
        </span>
        <span>
          <CalendarBlankIcon size={15} aria-hidden />
          <time dateTime={report.eventAt}>{dateText}</time>
        </span>
      </div>
      <div className={styles.footer}>{matchPill}</div>
      <span className={styles.arrow} aria-hidden>
        <ArrowDownRightIcon size={17} weight="bold" />
      </span>
    </Link>
  )
}
