"use client"

import Link from "next/link"
import { useRouter } from "next/navigation"
import {
  ArrowRightIcon,
  CalendarBlankIcon,
  CaretDownIcon,
  CheckCircleIcon,
  CircleNotchIcon,
  EyeSlashIcon,
  HourglassMediumIcon,
  IdentificationCardIcon,
  MagnifyingGlassIcon,
  MapPinIcon,
  PlusIcon,
  ProhibitIcon,
  SealCheckIcon,
  SparkleIcon,
  WarningCircleIcon,
  type Icon,
} from "@phosphor-icons/react"
import { startTransition, useEffect, useState } from "react"

import { useTranslator } from "@/lib/i18n/client"
import { displayValue } from "@/lib/i18n/labels"
import type { MessageKey } from "@/lib/i18n/messages"
import { readMatchingProgress } from "@/lib/matching/progress-actions"
import type { OwnedReportListItem } from "@/lib/reports/model"
import { localizePhotoOnly } from "@/lib/reports/photo-first"
import { cn } from "@/lib/utils"
import styles from "./report-list.module.css"
import { ActionLink, EmptyState, FilterTabs, ItemArt, PageHeading, SectionHeader, Tag } from "./ui"

type KindFilter = "" | "Lost" | "Found"

const isSearching = ({ matchingState }: OwnedReportListItem) =>
  matchingState === "queued" || matchingState === "processing"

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
      isSearching(report)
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
  const { t } = useTranslator()
  const [kind, setKind] = useState<KindFilter>("")
  const shown = reports.filter((report) => !kind || report.kind === kind)
  const open = shown.filter((report) => report.status === "Open")
  const claimed = open.filter((report) => report.claimStatus)
  const matched = open.filter((report) => !report.claimStatus && report.matchCount > 0)
  const looking = open.filter((report) => !report.claimStatus && report.matchCount === 0)
  const finished = shown.filter((report) => report.status !== "Open")
  const kinds: { value: KindFilter; label: string }[] = [
    { value: "", label: t("search.kindAll") },
    { value: "Lost", label: t("search.lost") },
    { value: "Found", label: t("search.found") },
  ]

  return (
    <div className={styles.page}>
      <PageHeading
        title={t("reports.myReports")}
        detail={t("reports.trackTheLostAndFoundItemsYou")}
        action={
          <ActionLink href="/workspace/reports/new">
            <PlusIcon size={18} weight="bold" aria-hidden /> {t("reports.reportAnItem")}
          </ActionLink>
        }
      />
      {reports.length === 0 ? (
        <EmptyState
          art="box"
          title={t("reports.youHavenTReportedAnyItems")}
          detail={t("reports.emptyDetail")}
          action={
            <div className={styles.emptyActions}>
              <ActionLink href="/workspace/reports/new?kind=Lost">{t("dash.lostAction")}</ActionLink>
              <ActionLink href="/workspace/reports/new?kind=Found" variant="secondary">{t("dash.foundAction")}</ActionLink>
            </div>
          }
        />
      ) : (
        <>
          <FilterTabs
            label={t("reports.filterByReportType")}
            current={kind}
            tabs={kinds.map((tab) => ({
              ...tab,
              count: reports.filter((report) => !tab.value || report.kind === tab.value).length,
            }))}
            onSelect={(value) => setKind(value as KindFilter)}
          />
          {shown.length === 0 && (
            <EmptyState compact art="box" title={t(kind === "Lost" ? "reports.noLostReports" : "reports.noFoundReports")} />
          )}
          <Group id="claimed" title={t("reports.groupClaimed")} detail={t("reports.groupClaimedDetail")} reports={claimed} />
          <Group id="matched" title={t("reports.groupMatches")} detail={t("reports.groupMatchesDetail")} reports={matched} />
          <Group id="looking" title={t("reports.groupLooking")} detail={t("reports.groupLookingDetail")} reports={looking} />
          {finished.length > 0 && (
            <details className={styles.finished} open={open.length === 0 || undefined}>
              <summary>
                <CaretDownIcon size={18} aria-hidden /> {t("reports.groupFinished", { count: finished.length })}
              </summary>
              <ul className={styles.list}>
                {finished.map((report) => <li key={report.id}><ReportRow report={report} /></li>)}
              </ul>
            </details>
          )}
        </>
      )}
    </div>
  )
}

function Group({ id, title, detail, reports }: {
  id: string
  title: string
  detail: string
  reports: OwnedReportListItem[]
}) {
  if (!reports.length) return null
  return (
    <section aria-labelledby={"reports-" + id}>
      <SectionHeader id={"reports-" + id} title={title} detail={detail} />
      <ul className={styles.list}>
        {reports.map((report) => <li key={report.id}><ReportRow report={report} /></li>)}
      </ul>
    </section>
  )
}

function standing(report: OwnedReportListItem): { tone: string; icon: Icon; text: MessageKey } {
  if (report.status === "Closed") return { tone: "done", icon: CheckCircleIcon, text: "reports.stepClosed" }
  if (report.status === "Cancelled") return { tone: "quiet", icon: ProhibitIcon, text: "reports.stepCancelled" }
  if (report.claimStatus === "Approved") {
    return {
      tone: "approved",
      icon: SealCheckIcon,
      text: report.kind === "Lost" ? "reports.approvedLost" : "reports.approvedFound",
    }
  }
  if (report.claimStatus) return { tone: "claim", icon: IdentificationCardIcon, text: "reports.stepClaimPending" }
  if (report.hidden) return { tone: "quiet", icon: EyeSlashIcon, text: report.held ? "reports.stepHeld" : "reports.stepHidden" }
  if (report.matchCount) return { tone: "match", icon: SparkleIcon, text: "dash.matchCount" }
  if (isSearching(report)) return { tone: "busy", icon: CircleNotchIcon, text: "reports.stepSearching" }
  if (report.matchingState === "failed") return { tone: "quiet", icon: WarningCircleIcon, text: "reports.stepFailed" }
  if (report.matchingState === "paused") return { tone: "quiet", icon: HourglassMediumIcon, text: "reports.stepPaused" }
  return { tone: "quiet", icon: MagnifyingGlassIcon, text: "reports.stepNoMatch" }
}

function ReportRow({ report: stored }: { report: OwnedReportListItem }) {
  const translator = useTranslator()
  const { t, date } = translator
  const report = localizePhotoOnly(stored, t)
  const { tone, icon: StandingIcon, text } = standing(report)
  return (
    <Link
      href={"/workspace/reports/" + report.id + (tone === "match" ? "#report-matches" : "")}
      className={styles.row}
    >
      <ItemArt
        listing={{ ...stored, zoneId: "", eventDate: stored.eventAt }}
        photo={report.hasPhoto ? { reportId: report.id, revision: report.revision } : null}
      />
      <span className={styles.copy}>
        <span className={styles.name}>
          <strong>{report.title}</strong>
          <Tag tone={report.kind === "Lost" ? "pink" : "mint"}>{displayValue(translator, report.kind)}</Tag>
        </span>
        <span className={styles.facts}>
          <span><MapPinIcon size={17} aria-hidden /> {report.zoneName}</span>
          <span>
            <CalendarBlankIcon size={17} aria-hidden />
            <time dateTime={report.eventAt}>
              {date(report.eventAt, { day: "numeric", month: "short", year: "numeric" })}
            </time>
          </span>
        </span>
      </span>
      <span className={styles.standing} data-tone={tone}>
        <StandingIcon
          className={cn(tone === "busy" && "eq-spinner")}
          size={18}
          weight={tone === "busy" ? "bold" : "fill"}
          aria-hidden
        />
        <span>{t(text, { count: report.matchCount })}</span>
      </span>
      <ArrowRightIcon className={styles.arrow} size={18} aria-hidden />
    </Link>
  )
}
