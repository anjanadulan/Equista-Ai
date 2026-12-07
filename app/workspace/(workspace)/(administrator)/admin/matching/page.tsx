import { displayValue } from "@/lib/i18n/labels"
import type { MessageKey } from "@/lib/i18n/messages"
import { getTranslator } from "@/lib/i18n/server"
import { requireViewer } from "@/lib/auth/viewer"
import { getDatabase } from "@/lib/db"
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
  type MatchingState,
} from "@/lib/matching/model"
import { replayMatchingJob } from "./actions"

const path = "/workspace/admin/matching"
const pageSize = 25
const errorLabels: Partial<Record<string, MessageKey>> = {
  enqueue_failed: "admin.matchingErrors.enqueue_failed",
  lease_expired: "admin.matchingErrors.lease_expired",
  clip_config: "admin.matchingErrors.clip_config",
  clip_unavailable: "admin.matchingErrors.clip_unavailable",
  clip_response: "admin.matchingErrors.clip_response",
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

type ReviewJob = {
  id: string
  report_id: string
  revision: number
  clip_version: string
  state: MatchingState
  attempt_count: number
  last_error: string | null
  updated_at: string
  can_replay: boolean
}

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
  const sql = getDatabase()
  const metrics = await sql`SELECT * FROM equista.read_match_feedback_metrics(${viewer.id})`
  const percent = (value: unknown) => value == null ? "—" : number(Number(value), { style: "percent", minimumFractionDigits: 1, maximumFractionDigits: 1 })
  const jobs = (await sql`
    SELECT job.id, job.report_id, job.revision, job.clip_version, job.state,
      job.attempt_count, job.last_error, job.updated_at::text,
      (job.state = 'failed' AND report.current_revision = job.revision
        AND report.status = 'Open' AND NOT report.hidden) AS can_replay
    FROM equista.matching_jobs AS job
    JOIN equista.reports AS report ON report.id = job.report_id
    WHERE job.state = ${state}
    ORDER BY job.updated_at DESC, job.id DESC
    LIMIT ${pageSize + 1} OFFSET ${(page - 1) * pageSize}
  `) as ReviewJob[]
  const href = (number: number) => path + "?state=" + state + "&page=" + number

  return (
    <>
      <Panel>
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
        ) : <p>{t("admin.noMatchFeedbackYet")}</p>}
      </Panel>
      <PageHeading
        title={t("admin.matchingJobs")}
        detail={t("admin.reviewBackgroundProcessingAndReplayFailedJobs")}
      />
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
      {jobs.length === 0 ? (
        <Feedback
          title={t("admin.noJobsInThisView")}
          detail={t("admin.changeTheFilterOrCheckAgainLater")}
        />
      ) : (
        <Panel>
          <ul className="eq-list">
            {jobs.slice(0, pageSize).map((job) => (
              <li className="eq-row" key={job.id}>
                <div className="eq-row-text">
                  <strong>{t("admin.report")}{" "} {job.report_id}</strong>
                  <small>
                    {t("admin.revisionNumber", { number: job.revision })} · {job.clip_version}
                  </small>
                  <small>
                    {t("admin.attemptCount", { count: job.attempt_count })} ·{" "}
                    {date(job.updated_at, { dateStyle: "medium", timeStyle: "short" })}
                  </small>
                  {job.last_error && (
                    <small>
                      {t(errorLabels[job.last_error] ?? "admin.processingError")}
                    </small>
                  )}
                </div>
                <Status>{matchingLabels[job.state]}</Status>
                {job.can_replay && (
                  <form action={replayMatchingJob}>
                    <input type="hidden" name="jobId" value={job.id} />
                    <Action type="submit" variant="secondary">
                      {t("admin.replay")}
                    </Action>
                  </form>
                )}
              </li>
            ))}
          </ul>
        </Panel>
      )}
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
