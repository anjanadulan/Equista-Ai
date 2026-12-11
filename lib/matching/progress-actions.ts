"use server"

import { readViewer } from "@/lib/auth/viewer"
import { getDatabase } from "@/lib/db"
import { isReportId } from "@/lib/reports/validation"
import { isMatchingState, MAX_SUGGESTIONS, type MatchingState } from "./model"
import { kickMatching } from "./runner"

export type MatchingProgress = {
  /** Matching state for the report's current revision, null when there is no job. */
  state: MatchingState | null
  revision: number
  /** Live suggestions for the current revision. */
  suggestions: number
}

/**
 * Cheap status read for a reporter watching their own report. While the job is
 * still pending it also schedules an in-process drain after the response, so
 * results arrive in seconds instead of on the Worker's next tick. The drain is
 * never awaited: Server Actions run one at a time per tab, so waiting here
 * would hold up every other button on the page.
 */
export async function readMatchingProgress(
  reportId: string
): Promise<MatchingProgress | null> {
  if (!isReportId(reportId)) return null
  const { viewer } = await readViewer()
  if (!viewer) return null

  const read = async () => {
    const sql = getDatabase()
    const [row] = await sql`
      SELECT report.current_revision AS revision, job.state,
        (SELECT least(count(*), ${MAX_SUGGESTIONS})::integer
          FROM equista.report_suggestions(${viewer.id}, ${reportId}) AS s
          WHERE s.report_revision = report.current_revision) AS suggestions
      FROM equista.reports AS report
      LEFT JOIN equista.matching_jobs AS job
        ON (job.report_id, job.revision) = (report.id, report.current_revision)
        AND job.model_version = equista.matching_model_version()
      WHERE report.id = ${reportId} AND report.owner_id = ${viewer.id}
    `
    if (!row) return null
    return {
      state: isMatchingState(row.state) ? row.state : null,
      revision: Number(row.revision),
      suggestions: Number(row.suggestions),
    } satisfies MatchingProgress
  }

  const progress = await read()
  // A "processing" job may hold an expired lease; reserving again reclaims it.
  if (progress?.state === "queued" || progress?.state === "processing") kickMatching()
  return progress
}
