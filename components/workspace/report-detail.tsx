"use client"

import Link from "next/link"
import { useRouter } from "next/navigation"
import {
  ArrowLeftIcon,
  CalendarBlankIcon,
  EyeSlashIcon,
  LockKeyIcon,
  MapPinIcon,
  PencilSimpleIcon,
  SealCheckIcon,
  ShieldCheckIcon,
  TagIcon,
} from "@phosphor-icons/react"
import { startTransition, useActionState, type ReactNode } from "react"

import { changeReportStatus } from "@/app/workspace/(workspace)/(reporter)/reports/actions"
import { ConfirmAction } from "@/components/ui/confirm-action"
import { useTranslator } from "@/lib/i18n/client"
import { displayValue } from "@/lib/i18n/labels"
import type { Translator } from "@/lib/i18n/messages"
import type { OwnedReport, ReportError } from "@/lib/reports/model"
import { localizePhotoOnly } from "@/lib/reports/photo-first"
import { cn } from "@/lib/utils"
import { PrivatePhoto } from "./private-photo"
import styles from "./report-detail.module.css"
import {
  ActionLink,
  Callout,
  FormFeedback,
  ItemArt,
  Status,
  Tag,
  Timeline,
  type TimelineEntry,
} from "./ui"
import work from "./work.module.css"

/** What happened to the report so far, and what comes next. */
function timeline(report: OwnedReport, matchCount: number, { t, date }: Translator): TimelineEntry[] {
  const lost = report.kind === "Lost"
  const reported: TimelineEntry = {
    id: "reported",
    state: "done",
    title: t("reports.stepReported"),
    detail: t(lost ? "reports.lostOn" : "reports.foundOn", { date: date(report.eventAt, { dateStyle: "medium" }) }),
  }
  if (report.status !== "Open") {
    const closed = report.status === "Closed"
    return [reported, {
      id: "ended",
      state: closed ? "done" : "stopped",
      title: t(closed ? "reports.stepClosed" : "reports.stepCancelled"),
      detail: t("reports.stepEndedDetail"),
    }]
  }

  const { matchingState } = report
  const searching = matchingState === "queued" || matchingState === "processing"
  const claimed = report.locked || report.claimPending
  const looking: TimelineEntry = claimed
    ? { id: "looking", state: "done", title: t("reports.stepLooking") }
    : report.hidden
      ? { id: "looking", state: "stopped", title: t("reports.stepLooking"), detail: t(report.held ? "reports.stepHeld" : "reports.stepHidden") }
      : {
          id: "looking",
          state: "current",
          title: t("reports.stepLooking"),
          detail: matchCount
            ? t("dash.matchCount", { count: matchCount })
            : searching
              ? t("reports.stepSearching")
              : matchingState === "failed"
                ? t("reports.stepFailed")
                : matchingState === "paused"
                  ? t("reports.stepPaused")
                  : t("reports.stepNoMatch"),
        }
  return [
    reported,
    looking,
    {
      id: "claim",
      state: report.locked ? "done" : claimed ? "current" : "upcoming",
      title: t(lost ? "reports.stepClaimLost" : "reports.stepClaimFound"),
      detail: report.locked ? t("reports.stepClaimApproved") : claimed ? t("reports.stepClaimPending") : undefined,
    },
    {
      id: "returned",
      state: report.locked ? "current" : "upcoming",
      title: t(lost ? "reports.stepReturnLost" : "reports.stepReturnFound"),
      detail: report.locked && !lost ? t("reports.stepCollect") : undefined,
    },
  ]
}

export function ReportScreen({
  report,
  matchCount = 0,
  notice,
  matches,
  hiddenDetails,
}: {
  report: OwnedReport
  matchCount?: number
  notice?: "saved" | "existing"
  /** Suggested matches, while the report is open. */
  matches?: ReactNode
  /** Questions for claimants, for a found report. */
  hiddenDetails?: ReactNode
}) {
  const translator = useTranslator()
  const { t, date } = translator
  const shown = localizePhotoOnly(report, t)
  const router = useRouter()
  const editable = report.status === "Open" && !report.locked
  const lost = report.kind === "Lost"

  const [{ complete, error }, changeStatus, busy] = useActionState(async (
    _: { complete?: boolean; error?: ReportError },
    status: "Closed" | "Cancelled"
  ): Promise<{ complete?: boolean; error?: ReportError }> => {
    try {
      const result = await changeReportStatus(report.id, String(report.revision), status)
      if (!result.ok) return { error: result.error }
      router.refresh()
      return { complete: true }
    } catch {
      return { error: { message: t("reports.unableToChangeTheReportStatusReload") } }
    }
  }, {})

  return (
    <article className={styles.root}>
      <Link className="eq-back" href="/workspace/reports">
        <ArrowLeftIcon size={16} aria-hidden /> {t("reports.myReports")}
      </Link>

      {notice && !complete && (
        <Callout live tone="success" title={t(notice === "existing" ? "reports.alreadySaved" : "reports.reportSaved")}>
          {report.status === "Open" && !report.hidden && t("reports.savedNext")}
        </Callout>
      )}
      {complete && <Callout live tone="success" title={t("reports.reportStatusUpdated")} />}
      {report.held && report.status === "Open" && (
        <Callout live tone="warning" title={t("reports.heldTitle")}>{t("reports.heldText")}</Callout>
      )}

      <header className={styles.top} data-photo={report.hasPhoto}>
        <figure className={styles.media}>
          {report.hasPhoto
            ? <PrivatePhoto key={report.revision} report={report} />
            : <ItemArt listing={report} large />}
          {report.hasPhoto && report.status === "Open" && (
            <figcaption>
              {report.photoMatchingApproved
                ? <><ShieldCheckIcon size={16} weight="fill" aria-hidden /> {t("reports.photoBlurredForOthers")}</>
                : <><EyeSlashIcon size={16} weight="fill" aria-hidden /> {t("reports.photoOnlyYou")}</>}
            </figcaption>
          )}
        </figure>
        <div className={styles.copy}>
          <div className={styles.tags}>
            <Tag tone={lost ? "pink" : "mint"}>{displayValue(translator, report.kind)}</Tag>
            {report.status !== "Open" && <Status>{report.status}</Status>}
            {report.hidden && <Status>{t("reports.hidden")}</Status>}
          </div>
          <h1>{shown.title}</h1>
          <p>{shown.summary}</p>
          <ul className={styles.facts}>
            <li><TagIcon size={18} aria-hidden /><span className="eq-sr-only">{t("reports.category")}: </span>{shown.categoryName}</li>
            <li><MapPinIcon size={18} aria-hidden /><span className="eq-sr-only">{t("common.campusZone")}: </span>{shown.zoneName}</li>
            <li>
              <CalendarBlankIcon size={18} aria-hidden /><span className="eq-sr-only">{t("common.eventDate")}: </span>
              <time dateTime={report.eventAt}>{date(report.eventAt, { dateStyle: "medium", timeStyle: "short" })}</time>
            </li>
          </ul>
          {editable && (
            <ActionLink href={"/workspace/reports/" + report.id + "/edit"} variant="secondary">
              <PencilSimpleIcon size={18} aria-hidden /> {t("reports.editReport")}
            </ActionLink>
          )}
        </div>
      </header>

      {report.status === "Open" && report.locked && (
        <section className={cn(work.next, "eq-pastel-mint")}>
          <span className={work.icon} aria-hidden><SealCheckIcon size={44} weight="duotone" /></span>
          <div>
            <h2>{t(lost ? "reports.approvedLost" : "reports.approvedFound")}</h2>
            <p>{t(lost ? "reports.approvedLostDetail" : "reports.stepCollect")}</p>
          </div>
          {lost && (
            <div className={work.actions}>
              <ActionLink href="/workspace/claims">{t("reports.openClaim")}</ActionLink>
            </div>
          )}
        </section>
      )}

      <div className={styles.columns}>
        <div className={styles.main}>
          {matches}
          {hiddenDetails}
          {report.details && (
            <section className={styles.section} aria-labelledby="report-private-title">
              <h2 id="report-private-title"><LockKeyIcon size={22} weight="duotone" aria-hidden /> {t("reports.privateNotes")}</h2>
              <p className={styles.private}>{report.details}</p>
              <p className={styles.quiet}>{t("reports.privateNote")}</p>
            </section>
          )}
        </div>

        <div className={styles.aside}>
          <section className={styles.section} aria-labelledby="report-progress-title">
            <h2 id="report-progress-title">{t("reports.whereItStands")}</h2>
            <Timeline label={t("reports.whereItStands")} entries={timeline(report, matchCount, translator)} />
            {report.locked && <p className={styles.quiet}>{t("reports.lockedNote")}</p>}
          </section>

          {editable && !complete && (
            <section className={styles.section} aria-labelledby="report-finish-title">
              <h2 id="report-finish-title">{t("reports.finishTitle")}</h2>
              <div className={styles.finish}>
                {(["Closed", "Cancelled"] as const).map((status) => {
                  const closing = status === "Closed"
                  const label = t(closing
                    ? lost ? "reports.finishLost" : "reports.finishFound"
                    : "reports.finishCancel")
                  return (
                    <ConfirmAction
                      key={status}
                      className={"eq-action " + (closing ? "eq-action-secondary" : "eq-action-plain")}
                      disabled={busy}
                      confirmation={{
                        title: t(closing ? "reports.closeThisReport" : "reports.cancelThisReport"),
                        description: t(closing ? "reports.closeReportDetail" : "reports.cancelReportDetail"),
                        confirmLabel: t(closing ? "reports.closeReport" : "reports.cancelReport"),
                        destructive: !closing,
                      }}
                      onConfirm={() => startTransition(() => changeStatus(status))}
                    >
                      {busy ? t("common.saving") : label}
                    </ConfirmAction>
                  )
                })}
              </div>
              <FormFeedback error={busy ? null : error ?? null} />
            </section>
          )}
        </div>
      </div>
    </article>
  )
}
