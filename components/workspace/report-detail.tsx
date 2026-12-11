"use client"

import { displayValue } from "@/lib/i18n/labels"
import { useTranslator } from "@/lib/i18n/client"
import { intlLocale } from "@/lib/i18n/locale"
import { ConfirmAction } from "@/components/ui/confirm-action"
import Link from "next/link"
import { useRouter } from "next/navigation"
import {
  ArrowLeftIcon,
  CalendarBlankIcon,
  CheckCircleIcon,
  CircleDashedIcon,
  CircleNotchIcon,
  EyeSlashIcon,
  LockKeyIcon,
  MapPinIcon,
  PauseCircleIcon,
  PencilSimpleIcon,
  ProhibitIcon,
  ShieldCheckIcon,
  TagIcon,
  WarningCircleIcon,
  XCircleIcon,
  type Icon,
} from "@phosphor-icons/react"
import { startTransition, useActionState } from "react"

import { changeReportStatus } from "@/app/workspace/(workspace)/(reporter)/reports/actions"
import type { OwnedReport, ReportError } from "@/lib/reports/model"
import { PrivatePhoto } from "./private-photo"
import styles from "./report-detail.module.css"
import { ActionLink, FormFeedback, ItemArt, Status, Tag } from "./ui"
import { localizePhotoOnly } from "@/lib/reports/photo-first"

type StepState =
  | "done"
  | "active"
  | "attention"
  | "paused"
  | "waiting"
  | "inactive"
  | "ended"

const stepIcons: Record<StepState, Icon> = {
  done: CheckCircleIcon,
  active: CircleNotchIcon,
  attention: WarningCircleIcon,
  paused: PauseCircleIcon,
  waiting: CircleDashedIcon,
  inactive: ProhibitIcon,
  ended: XCircleIcon,
}

export function ReportScreen({
  report,
  notice,
}: {
  report: OwnedReport
  notice?: "saved" | "existing"
}) {
  const translator = useTranslator()
  const { t, locale } = translator
  const shown = localizePhotoOnly(report, t)
  const router = useRouter()
  const editable = report.status === "Open" && !report.locked
  const isLost = report.kind === "Lost"

  const [statusResult, changeStatus, busy] = useActionState(async (
    _: { complete?: boolean; error?: ReportError },
    status: "Closed" | "Cancelled"
  ): Promise<{ complete?: boolean; error?: ReportError }> => {
    try {
      const result = await changeReportStatus(
        report.id,
        String(report.revision),
        status
      )
      if (result.ok) {
        router.refresh()
        return { complete: true }
      }
      return { error: result.error }
    } catch {
      return { error: { message: t("reports.unableToChangeTheReportStatusReload") } }
    }
  }, {})
  const { complete, error } = statusResult

  const when = new Intl.DateTimeFormat(intlLocale(locale), {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Asia/Colombo",
  }).format(new Date(report.eventAt))

  // Matching progress is derived from the owner's view of the report.
  const [matchState, matchLabel]: [StepState, string] =
    report.status !== "Open"
      ? ["inactive", t("reports.stateNotRunning")]
      : report.hidden
        ? ["paused", t("reports.statePaused")]
        : report.matchingState === "queued" || report.matchingState === "processing"
          ? ["active", t("reports.stateInProgress")]
          : report.matchingState === "complete"
            ? ["done", t("reports.stateDone")]
            : report.matchingState === "failed"
              ? ["attention", t("reports.stateNeedsReview")]
              : report.matchingState === "paused"
                ? ["paused", t("reports.statePaused")]
                : report.matchingState === "superseded"
                  ? ["inactive", t("reports.stateNotRunning")]
                  : ["waiting", t("reports.stateWaiting")]

  const claimState: [StepState, string] = report.locked
    ? ["done", t("reports.stateDone")]
    : report.status !== "Open"
      ? ["inactive", t("reports.stateNotRunning")]
      : ["waiting", t("reports.stateWaiting")]

  const resolvedState: [StepState, string] =
    report.status === "Closed"
      ? ["done", t("reports.stateDone")]
      : report.status === "Cancelled"
        ? ["ended", t("reports.stateCancelled")]
        : ["waiting", t("reports.stateWaiting")]

  const steps: { key: string; label: string; state: StepState; stateLabel: string }[] = [
    { key: "reported", label: t("reports.progressReported"), state: "done", stateLabel: t("reports.stateDone") },
    { key: "matching", label: t("reports.progressMatching"), state: matchState, stateLabel: matchLabel },
    { key: "claim", label: t("reports.progressClaim"), state: claimState[0], stateLabel: claimState[1] },
    { key: "resolved", label: t("reports.progressResolved"), state: resolvedState[0], stateLabel: resolvedState[1] },
  ]

  return (
    <article className={styles.root}>
      <Link className={"eq-back " + styles.back} href="/workspace/reports">
        <ArrowLeftIcon size={16} aria-hidden /> {t("reports.myReports")}
      </Link>

      {notice && !complete && (
        <p className="eq-form-success" role="status">
          {notice === "existing"
            ? t("reports.thisReportWasAlreadySavedReviewThe")
            : t("reports.reportSaved")}
        </p>
      )}

      <section className={styles.hero} data-kind={isLost ? "lost" : "found"}>
        <div className={styles.media}>
          {report.hasPhoto ? (
            <PrivatePhoto key={report.revision} report={report} />
          ) : (
            <ItemArt listing={report} large />
          )}
        </div>

        <div className={styles.heroBody}>
          <p className={styles.eyebrow}>{t("reports.reportDetails")}</p>
          <div className={styles.badges}>
            <Tag tone={isLost ? "pink" : "mint"} className={styles.kindTag}>
              {displayValue(translator, report.kind)}
            </Tag>
            <Status>{report.status}</Status>
            {report.hidden && <Status>{t("reports.hidden")}</Status>}
          </div>
          <h1 className={styles.title}>{shown.title}</h1>
          <p className={styles.summary}>{shown.summary}</p>

          <dl className={styles.facts}>
            <div>
              <dt>
                <TagIcon size={16} aria-hidden /> {t("reports.category")}
              </dt>
              <dd>{shown.categoryName}</dd>
            </div>
            <div>
              <dt>
                <MapPinIcon size={16} aria-hidden /> {t("common.campusZone")}
              </dt>
              <dd>{shown.zoneName}</dd>
            </div>
            <div>
              <dt>
                <CalendarBlankIcon size={16} aria-hidden /> {t("common.eventDate")}
              </dt>
              <dd>
                <time dateTime={report.eventAt}>{when}</time>
              </dd>
            </div>
          </dl>

          {editable && (
            <div className={styles.actions}>
              <ActionLink
                href={"/workspace/reports/" + report.id + "/edit"}
                variant="secondary"
                className={styles.actionButton}
              >
                <PencilSimpleIcon size={16} aria-hidden /> {t("reports.editReport")}
              </ActionLink>
              {!complete &&
                (["Closed", "Cancelled"] as const).map((status) => (
                  <ConfirmAction
                    key={status}
                    className={
                      styles.actionButton + " eq-action " +
                      (status === "Closed" ? "eq-action-secondary" : "eq-action-danger")
                    }
                    disabled={busy}
                    confirmation={{
                      title: status === "Closed" ? t("reports.closeThisReport") : t("reports.cancelThisReport"),
                      description: status === "Closed" ? t("reports.closeReportDetail") : t("reports.cancelReportDetail"),
                      confirmLabel: status === "Closed" ? t("reports.closeReport") : t("reports.cancelReport"),
                      destructive: status === "Cancelled",
                    }}
                    onConfirm={() => startTransition(() => changeStatus(status))}
                  >
                    {busy
                      ? t("common.saving")
                      : status === "Closed"
                        ? t("reports.closeReport")
                        : t("reports.cancelReport")}
                  </ConfirmAction>
                ))}
            </div>
          )}
          <FormFeedback
            error={busy ? null : error ?? null}
            complete={complete}
            message={t("reports.reportStatusUpdated")}
          />
        </div>
      </section>

      <section className={styles.card} aria-labelledby="report-progress-title">
        <h2 id="report-progress-title" className={styles.cardTitle}>
          {t("reports.progressTitle")}
        </h2>
        <ol className={styles.steps}>
          {steps.map((step) => {
            const Icon = stepIcons[step.state]
            return (
              <li key={step.key} className={styles.step} data-state={step.state}>
                <span className={styles.stepIcon} aria-hidden>
                  <Icon
                    size={20}
                    weight={step.state === "done" ? "fill" : "bold"}
                    className={step.state === "active" ? styles.spin : undefined}
                  />
                </span>
                <span className={styles.stepText}>
                  <strong>{step.label}</strong>
                  <small>{step.stateLabel}</small>
                </span>
              </li>
            )
          })}
        </ol>
        {report.locked && (
          <p className={styles.note}>{t("reports.anApprovedClaimIsUnderReviewReport")}</p>
        )}
      </section>

      <section className={styles.card + " " + styles.privateCard} aria-labelledby="report-private-title">
        <div className={styles.privateHead}>
          <span className={styles.lockChip} aria-hidden>
            <LockKeyIcon size={20} weight="duotone" />
          </span>
          <div>
            <h2 id="report-private-title" className={styles.cardTitle}>
              {t("reports.privateReportDetails")}
            </h2>
            <p className={styles.note}>{t("reports.privateNote")}</p>
          </div>
        </div>

        {report.details ? (
          <p className={styles.privateText}>{report.details}</p>
        ) : (
          <p className={styles.note}>{t("reports.noPrivateDetails")}</p>
        )}

        <p className={styles.consent}>
          {!report.hasPhoto ? (
            <>
              <EyeSlashIcon size={18} aria-hidden /> {t("reports.noPrivatePhoto")}
            </>
          ) : report.photoMatchingApproved ? (
            <>
              <ShieldCheckIcon size={18} aria-hidden /> {t("reports.photoMatchingAgreed")}
            </>
          ) : (
            <>
              <EyeSlashIcon size={18} aria-hidden /> {t("reports.photoMatchingNotAgreed")}
            </>
          )}
        </p>
      </section>
    </article>
  )
}
