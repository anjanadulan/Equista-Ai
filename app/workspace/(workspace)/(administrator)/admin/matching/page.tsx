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
const errorLabels: Record<string, string> = {
  enqueue_failed: "Queue delivery unavailable",
  lease_expired: "Processing stopped before completion",
  clip_config: "CLIP request rejected or configuration missing",
  clip_unavailable: "CLIP unavailable",
  clip_response: "Invalid CLIP result",
  jina_config: "Jina request rejected or configuration missing",
  jina_unavailable: "Jina unavailable",
  jina_response: "Invalid Jina result",
  blob_config: "Private photo storage configuration rejected",
  blob_unavailable: "Private photo storage unavailable",
  photo_invalid: "Approved photo missing or invalid",
  gpt_config: "GPT request rejected or configuration missing",
  gpt_unavailable: "GPT unavailable",
  gpt_response: "Invalid GPT result",
}
const dateFormat = new Intl.DateTimeFormat("en-LK", {
  timeZone: "Asia/Colombo",
  dateStyle: "medium",
  timeStyle: "short",
})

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
  await requireViewer(path, "Administrator")
  const params = await searchParams
  const state = isMatchingState(params.state) ? params.state : "failed"
  const page =
    typeof params.page === "string" && /^[1-9]\d{0,5}$/.test(params.page)
      ? Number(params.page)
      : 1
  const sql = getDatabase()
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
      <PageHeading
        title="Matching jobs"
        detail="Review background processing and replay failed jobs."
      />
      {params.replay === "queued" && (
        <p className="demo-form-success" role="status">
          Job queued for replay.
        </p>
      )}
      {params.replay === "unavailable" && (
        <p className="demo-form-error" role="alert">
          This job is no longer eligible for replay.
        </p>
      )}
      {params.replay === "error" && (
        <p className="demo-form-error" role="alert">
          Replay could not be confirmed. Check the job before retrying.
        </p>
      )}
      <nav className="demo-form-actions" aria-label="Filter matching jobs">
        {matchingStates.map((value) => (
          <ActionLink
            key={value}
            href={path + "?state=" + value}
            variant={state === value ? "secondary" : "plain"}
          >
            {matchingLabels[value]}
          </ActionLink>
        ))}
      </nav>
      {jobs.length === 0 ? (
        <Feedback
          title="No jobs in this view"
          detail="Change the filter or check again later."
        />
      ) : (
        <Panel>
          <ul className="demo-list">
            {jobs.slice(0, pageSize).map((job) => (
              <li className="demo-row" key={job.id}>
                <div className="demo-row-text">
                  <strong>Report {job.report_id}</strong>
                  <small>
                    Revision {job.revision} · {job.clip_version}
                  </small>
                  <small>
                    {job.attempt_count}{" "}
                    {job.attempt_count === 1 ? "attempt" : "attempts"} ·{" "}
                    {dateFormat.format(new Date(job.updated_at))}
                  </small>
                  {job.last_error && (
                    <small>
                      {errorLabels[job.last_error] ?? "Processing error"}
                    </small>
                  )}
                </div>
                <Status>{matchingLabels[job.state]}</Status>
                {job.can_replay && (
                  <form action={replayMatchingJob}>
                    <input type="hidden" name="jobId" value={job.id} />
                    <Action type="submit" variant="secondary">
                      Replay
                    </Action>
                  </form>
                )}
              </li>
            ))}
          </ul>
        </Panel>
      )}
      {(page > 1 || jobs.length > pageSize) && (
        <nav className="demo-form-actions" aria-label="Matching job pages">
          {page > 1 && (
            <ActionLink href={href(page - 1)} variant="secondary">
              Previous
            </ActionLink>
          )}
          {jobs.length > pageSize && (
            <ActionLink href={href(page + 1)} variant="secondary">
              Next
            </ActionLink>
          )}
        </nav>
      )}
    </>
  )
}
