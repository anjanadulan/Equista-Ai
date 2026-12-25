import { displayValue } from "@/lib/i18n/labels"
import type { MessageKey } from "@/lib/i18n/messages"
import { getTranslator, titled } from "@/lib/i18n/server"
import { ArrowsClockwiseIcon, CaretDownIcon, ChartBarIcon, WarningIcon } from "@phosphor-icons/react/dist/ssr"
import { requireViewer } from "@/lib/auth/viewer"
import { Action, ActionLink, Callout, EmptyState, FilterTabs, PageHeading } from "@/components/workspace/ui"
import work from "@/components/workspace/work.module.css"
import {
  isMatchingState,
  matchingLabels,
  matchingStates,
  type MatchingState,
} from "@/lib/matching/model"
import {
  listMatchingJobsForReview,
  readMatchFeedbackMetrics,
} from "@/lib/matching/repository"
import { replayMatchingJob } from "./actions"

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

const stateNotes = {
  failed: "admin.stateNotes.failed",
  queued: "admin.stateNotes.queued",
  processing: "admin.stateNotes.processing",
  complete: "admin.stateNotes.complete",
  paused: "admin.stateNotes.paused",
  superseded: "admin.stateNotes.superseded",
} as const satisfies Record<MatchingState, MessageKey>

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
    <div className={work.page}>
      <PageHeading title={t("admin.matchingJobs")} detail={t("admin.reviewBackgroundProcessingAndReplayFailedJobs")} />
      {params.replay === "queued" && <Callout live tone="success" title={t("admin.jobQueuedForReplay")} />}
      {params.replay === "unavailable" && <Callout live tone="warning" title={t("admin.thisJobIsNoLongerEligibleFor")} />}
      {params.replay === "error" && <Callout live tone="warning" title={t("admin.replayCouldNotBeConfirmedCheckThe")} />}
      <FilterTabs
        label={t("admin.filterMatchingJobs")}
        current={state}
        tabs={matchingStates.map((value) => ({
          value, href: path + "?state=" + value, label: displayValue(translator, matchingLabels[value]),
        }))}
      />
      <p className={work.note}>{t(stateNotes[state])}</p>
      {jobs.length ? (
        <ul className={work.rows}>
          {jobs.slice(0, pageSize).map((job) => (
            <li className={work.foldRow} key={job.id}>
              <details className={work.fold}>
                <summary>
                  <span className={work.icon} aria-hidden>
                    {job.state === "failed" ? <WarningIcon size={24} weight="duotone" /> : <ArrowsClockwiseIcon size={24} weight="duotone" />}
                  </span>
                  <span>
                    <strong>{job.report_title ?? t("admin.matchingJobItemUnavailable")}</strong>
                    {job.last_error && <span>{t(errorLabels[job.last_error] ?? "admin.processingError")}</span>}
                    <small>
                      <time dateTime={new Date(job.updated_at).toISOString()}>
                        {date(job.updated_at, { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Colombo" })}
                      </time>
                    </small>
                  </span>
                  <span className={work.side}>{t("admin.matchingJobDetails")}</span>
                  <CaretDownIcon className={work.caret} size={16} aria-hidden />
                </summary>
                <div className={work.foldBody}>
                  <dl className={work.facts}>
                    <div><dt>{t("admin.report")}</dt><dd>{job.report_id}</dd></div>
                    <div><dt>{t("admin.matchingJobModel")}</dt><dd>{job.model_version}</dd></div>
                    <div><dt>{t("admin.revisionNumber", { number: job.revision })}</dt><dd>{t("admin.attemptCount", { count: job.attempt_count })}</dd></div>
                  </dl>
                </div>
              </details>
              {job.can_replay && (
                <form action={replayMatchingJob}>
                  <input type="hidden" name="jobId" value={job.id} />
                  <Action type="submit">{t("admin.replay")}</Action>
                </form>
              )}
            </li>
          ))}
        </ul>
      ) : state === "failed" ? (
        <EmptyState art="done" title={t("admin.matchingWorks")} detail={t("admin.matchingWorksDetail")} />
      ) : (
        <EmptyState title={t("admin.noJobsInThisView")} detail={t("admin.changeTheFilterOrCheckAgainLater")} />
      )}
      {(page > 1 || jobs.length > pageSize) && (
        <nav className={work.actions} aria-label={t("admin.matchingJobPages")}>
          {page > 1 && <ActionLink href={href(page - 1)} variant="secondary">{t("admin.previous")}</ActionLink>}
          {jobs.length > pageSize && <ActionLink href={href(page + 1)} variant="secondary">{t("admin.next")}</ActionLink>}
        </nav>
      )}
      <details className={work.fold}>
        <summary>
          <span className={work.icon} aria-hidden><ChartBarIcon size={22} weight="duotone" /></span>
          <span>
            <strong>{t("admin.matchFeedbackQuality")}</strong>
            <small>{t("admin.matchFeedbackQualityDetail")}</small>
          </span>
          <CaretDownIcon className={work.caret} size={18} aria-hidden />
        </summary>
        <div className={work.foldBody}>
          {metrics.length ? metrics.map((row) => (
            <div key={row.ranker_version + row.band}>
              <h3>{displayValue(translator, row.band)}</h3>
              <dl className={work.facts}>
                <div><dt>{t("admin.firstWasRight")}</dt><dd>{percent(row.precision_at_1)}</dd></div>
                <div><dt>{t("admin.firstFiveWereRight")}</dt><dd>{percent(row.precision_at_5)}</dd></div>
                <div><dt>{t("admin.confirmedByReturn")}</dt><dd>{percent(row.confirmed_rate)}</dd></div>
                <div><dt>{t("admin.basedOn")}</dt><dd>{t("admin.feedbackCounts", { suggestions: Number(row.suggestions), claims: Number(row.claims), handovers: Number(row.handovers) })}</dd></div>
                <div><dt>{t("admin.matchingJobModel")}</dt><dd>{row.ranker_version}</dd></div>
              </dl>
            </div>
          )) : <p className={work.note}>{t("admin.noMatchFeedbackYet")}</p>}
        </div>
      </details>
    </div>
  )
}
