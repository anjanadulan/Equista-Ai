import { displayValue } from "@/lib/i18n/labels"
import type { MessageKey } from "@/lib/i18n/messages"
import { getTranslator, titled } from "@/lib/i18n/server"
import { MotionList } from "@/components/ui/motion-list"
import { requireViewer } from "@/lib/auth/viewer"
import {
  Action,
  ActionLink,
  Feedback,
  PageHeading,
  Panel,
  Status,
} from "@/components/workspace/ui"
import {
  isMatchingState,
  matchingLabels,
  matchingStates,
} from "@/lib/matching/model"
import {
  listMatchingJobsForReview,
  readMatchFeedbackMetrics,
} from "@/lib/matching/repository"
import { replayMatchingJob } from "./actions"
import styles from "./matching-jobs.module.css"

const path = "/workspace/admin/matching"
const pageSize = 25
const errorLabels: Partial<Record<string, MessageKey>> = {
  enqueue_failed: "admin.matchingErrors.enqueue_failed",
  lease_expired: "admin.matchingErrors.lease_expired",
  jina_config: "admin.matchingErrors.jina_config",
  jina_unavailable: "admin.matchingErrors.jina_unavailable",
  jina_response: "admin.matchingErrors.jina_response",
  blob_config: "admin.matchingErrors.blob_config",
  blob_unavailable: "admin.matchingErrors.blob_unavailable",
  photo_invalid: "admin.matchingErrors.photo_invalid",
  gpt_config: "admin.matchingErrors.gpt_config",
  gpt_unavailable: "admin.matchingErrors.gpt_unavailable",
  gpt_response: "admin.matchingErrors.gpt_response",
}

export const generateMetadata = titled("nav.matchingJobs")

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{
    state?: string | string[]
    page?: string | string[]
    replay?: string | string[]
  }>
}) {
  const translator = await getTranslator()
  const { t, number, date } = translator
  const viewer = await requireViewer(path, "Administrator")
  const params = await searchParams
  const state = isMatchingState(params.state) ? params.state : "failed"
  const page =
    typeof params.page === "string" && /^[1-9]\d{0,5}$/.test(params.page)
      ? Number(params.page)
      : 1
  const metrics = await readMatchFeedbackMetrics(viewer.id)
  const percent = (value: unknown) => value == null ? "—" : number(Number(value), { style: "percent", minimumFractionDigits: 1, maximumFractionDigits: 1 })
  const jobs = await listMatchingJobsForReview({ state, page, pageSize })
  const href = (number: number) => path + "?state=" + state + "&page=" + number

  return (
    <>
      <PageHeading
        title={t("admin.matchingJobs")}
        detail={t("admin.reviewBackgroundProcessingAndReplayFailedJobs")}
      />
      <Panel className="eq-admin-detail eq-match-quality">
        <h2>{t("admin.matchFeedbackQuality")}</h2>
        {metrics.length ? (
          <ul>
            {metrics.map((row) => (
              <li key={row.ranker_version + row.band}>
                <strong>{row.ranker_version} · {displayValue(translator, row.band)}</strong>
                <p>{t("analytics.precisionMetrics", { first: percent(row.precision_at_1), fifth: percent(row.precision_at_5), confirmed: percent(row.confirmed_rate) })}</p>
                <p>{t("admin.feedbackCounts", { suggestions: Number(row.suggestions), claims: Number(row.claims), handovers: Number(row.handovers) })}</p>
              </li>
            ))}
          </ul>
        ) : <p className="eq-helper">{t("admin.noMatchFeedbackYet")}</p>}
      </Panel>
      {params.replay === "queued" && (
        <p className="eq-form-success" role="status">
          {t("admin.jobQueuedForReplay")}
        </p>
      )}
      {params.replay === "unavailable" && (
        <p className="eq-form-error" role="alert">
          {t("admin.thisJobIsNoLongerEligibleFor")}
        </p>
      )}
      {params.replay === "error" && (
        <p className="eq-form-error" role="alert">
          {t("admin.replayCouldNotBeConfirmedCheckThe")}
        </p>
      )}
      <nav className="eq-form-actions" aria-label={t("admin.filterMatchingJobs")}>
        {matchingStates.map((value) => (
          <ActionLink
            key={value}
            href={path + "?state=" + value}
            variant={state === value ? "secondary" : "plain"}
          >
            {displayValue(translator, matchingLabels[value])}
          </ActionLink>
        ))}
      </nav>
      <MotionList
        role={jobs.length ? "list" : undefined}
        className={styles.list}
        empty={
          <Feedback
            title={t("admin.noJobsInThisView")}
            detail={t("admin.changeTheFilterOrCheckAgainLater")}
          />
        }
      >
        {jobs.slice(0, pageSize).map((job) => (
          <div className={`eq-panel ${styles.job}`} key={job.id}>
            <div className={styles.jobHeader}>
              <div className={styles.jobHeading}>
                <h2>{job.report_title ?? t("admin.matchingJobItemUnavailable")}</h2>
                <time dateTime={new Date(job.updated_at).toISOString()}>
                  {date(job.updated_at, { dateStyle: "medium", timeStyle: "short" })}
                </time>
              </div>
              <Status>{matchingLabels[job.state]}</Status>
            </div>
            {job.last_error && (
              <p className="eq-helper">{t(errorLabels[job.last_error] ?? "admin.processingError")}</p>
            )}
            <div className={styles.jobFooter}>
              <details className={styles.details}>
                <summary>{t("admin.matchingJobDetails")}</summary>
                <dl>
                  <div><dt>{t("admin.report")}</dt><dd><code>{job.report_id}</code></dd></div>
                  <div><dt>{t("admin.matchingJobModel")}</dt><dd><code>{job.model_version}</code></dd></div>
                </dl>
                <p>{t("admin.revisionNumber", { number: job.revision })} · {t("admin.attemptCount", { count: job.attempt_count })}</p>
              </details>
              {job.can_replay && (
                <form action={replayMatchingJob}>
                  <input type="hidden" name="jobId" value={job.id} />
                  <Action type="submit" variant="secondary">{t("admin.replay")}</Action>
                </form>
              )}
            </div>
          </div>
        ))}
      </MotionList>
      {(page > 1 || jobs.length > pageSize) && (
        <nav className="eq-form-actions" aria-label={t("admin.matchingJobPages")}>
          {page > 1 && (
            <ActionLink href={href(page - 1)} variant="secondary">
              {t("admin.previous")}
            </ActionLink>
          )}
          {jobs.length > pageSize && (
            <ActionLink href={href(page + 1)} variant="secondary">
              {t("admin.next")}
            </ActionLink>
          )}
        </nav>
      )}
    </>
  )
}
