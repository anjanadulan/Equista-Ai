import "server-only"

import { cache } from "react"
import { getDatabase } from "@/lib/db"
import type { SafeListing } from "@/lib/reports/model"
import { isReportId } from "@/lib/reports/validation"
import { MAX_SUGGESTIONS, type MatchFactors, type MatchingState } from "./model"

export type MatchSuggestion = {
  id: string
  reportRevision: number
  score: number
  confirmed: boolean
  factors: MatchFactors
  listing: SafeListing
  /** Revision of the matched report's photo, when its owner approved photo matching. */
  listingPhotoRevision: number | null
}

type SuggestionRow = {
  confirmed: boolean
  candidate_id: string
  report_revision: number
  score: number
  factors: MatchFactors
  listing_id: string
  kind: SafeListing["kind"]
  title: string
  summary: string
  category_id: string
  category_name: string
  zone_id: string
  zone_name: string
  event_date: string
  listing_photo_revision: number | null
}

function suggestion(row: SuggestionRow): MatchSuggestion {
  return {
    id: row.candidate_id,
    reportRevision: row.report_revision,
    score: row.score,
    confirmed: row.confirmed,
    factors: row.factors,
    listing: {
      id: row.listing_id,
      kind: row.kind,
      title: row.title,
      summary: row.summary,
      categoryId: row.category_id,
      categoryName: row.category_name,
      zoneId: row.zone_id,
      zoneName: row.zone_name,
      eventDate: row.event_date,
    },
    listingPhotoRevision: row.listing_photo_revision,
  }
}

/** The matched report's photo, in the shape ItemArt and ItemDetails accept. */
export function matchPhoto(match: MatchSuggestion) {
  return match.listingPhotoRevision === null
    ? null
    : { reportId: match.listing.id, revision: match.listingPhotoRevision }
}

/**
 * Only the two reporters of an active match may see each other's photo, and only
 * while the photo's owner approves it for matching. getMatchedCurrentPhoto applies
 * the same rule when the photo is requested.
 */
async function querySuggestions(
  actor: string,
  reportId: string,
  candidateId: string | null
) {
  const sql = getDatabase()
  const rows = await sql`
    SELECT candidate_id, report_revision, score::float8, factors, listing_id, kind,
      title, summary, category_id, category_name, zone_id, zone_name, event_date::text,
      EXISTS (SELECT 1 FROM equista.match_feedback
        WHERE candidate_id = suggestions.candidate_id AND actor_id = ${actor}
          AND verdict = 'confirmed') AS confirmed,
      (SELECT photo.revision
        FROM equista.reports AS listing
        JOIN equista.profiles AS owner ON owner.id = listing.owner_id AND owner.deleted_at IS NULL
        JOIN equista.report_photos AS photo
          ON (photo.report_id, photo.revision) = (listing.id, listing.current_revision)
        WHERE listing.id = suggestions.listing_id
          AND photo.matching_approval_model = equista.matching_model_version()
          AND NOT EXISTS (SELECT 1 FROM equista.purged_photos AS purged
            WHERE purged.object_key = photo.object_key)
      ) AS listing_photo_revision
    FROM equista.report_suggestions(${actor}, ${reportId}, ${candidateId}) AS suggestions
    ORDER BY score DESC, listing_id
    LIMIT ${MAX_SUGGESTIONS}
  `
  return (rows as SuggestionRow[]).map(suggestion)
}

export async function listReportSuggestions(actor: string, reportId: string) {
  if (!isReportId(reportId)) return []
  return await querySuggestions(actor, reportId, null)
}

export async function getReportSuggestion(
  actor: string,
  reportId: string,
  id: string
) {
  if (!isReportId(reportId) || !isReportId(id)) return null
  const [match] = await querySuggestions(actor, reportId, id)
  return match ?? null
}

/** The current photo of a report the viewer is matched with, if they may see it. */
export async function getMatchedCurrentPhoto(
  viewer: string,
  reportId: string,
  revision: number
) {
  const sql = getDatabase()
  const [row] = await sql`
    SELECT photo.object_key AS "objectKey", photo.content_type AS "contentType"
    FROM equista.report_photos AS photo
    JOIN equista.reports AS report ON report.id = photo.report_id
    JOIN equista.profiles AS owner ON owner.id = report.owner_id AND owner.deleted_at IS NULL
    JOIN equista.active_match_candidates AS pair
      ON (pair.found_id = photo.report_id AND pair.found_revision = photo.revision
          AND pair.lost_owner = ${viewer})
      OR (pair.lost_id = photo.report_id AND pair.lost_revision = photo.revision
          AND pair.found_owner = ${viewer})
    WHERE photo.report_id = ${reportId} AND photo.revision = ${revision}
      AND photo.matching_approval_model = equista.matching_model_version()
      AND NOT EXISTS (SELECT 1 FROM equista.purged_photos AS purged
        WHERE purged.object_key = photo.object_key)
      AND NOT EXISTS (SELECT 1 FROM equista.match_feedback AS feedback
        WHERE feedback.candidate_id = pair.id AND feedback.actor_id = ${viewer}
          AND feedback.verdict = 'rejected')
    LIMIT 1
  `
  return row as { objectKey: string; contentType: string } | undefined
}

export async function listDismissedMatches(actor: string, reportId: string) {
  if (!isReportId(reportId)) return []
  const sql = getDatabase()
  return await sql`
    SELECT pair.id, rev.title
    FROM equista.match_feedback AS feedback
    JOIN equista.active_match_candidates AS pair ON pair.id = feedback.candidate_id
    JOIN equista.report_revisions AS rev ON (rev.report_id, rev.revision) =
      (CASE WHEN pair.lost_id = ${reportId}::uuid THEN pair.found_id ELSE pair.lost_id END,
       CASE WHEN pair.lost_id = ${reportId}::uuid THEN pair.found_revision ELSE pair.lost_revision END)
    WHERE feedback.actor_id = ${actor} AND feedback.verdict = 'rejected'
      AND ((pair.lost_id = ${reportId} AND pair.lost_owner = ${actor})
        OR (pair.found_id = ${reportId} AND pair.found_owner = ${actor}))
    ORDER BY feedback.created_at DESC, pair.id
  ` as { id: string; title: string }[]
}

export const INBOX_PAGE_SIZE = 24

export const countUnreadMatchAlerts = cache(async (actor: string) => {
  const sql = getDatabase()
  const [row] = await sql`
    SELECT count(*)::integer AS unread
    FROM equista.active_match_alerts
    WHERE recipient_id = ${actor} AND read_at IS NULL
  `
  return row.unread as number
})

export async function readMatchAlert(actor: string, id: string) {
  if (!isReportId(id)) return null
  const sql = getDatabase()
  const [row] = await sql`
    SELECT report_id AS "reportId", candidate_id AS "candidateId"
    FROM equista.read_match_alert(${actor}, ${id})
  `
  return (
    (row as { reportId: string; candidateId: string } | undefined) ?? null
  )
}

export async function recordMatchFeedback(input: {
  actorId: string
  reportId: string
  candidateId: string
  verdict: "confirmed" | "rejected"
  reason: string | null
}): Promise<boolean> {
  const { actorId, reportId, candidateId, verdict, reason } = input
  const sql = getDatabase()
  const [result] = await sql`
    SELECT equista.save_match_feedback(${actorId}, ${reportId}, ${candidateId}, ${verdict}, ${reason}) AS saved
  `
  return Boolean(result.saved)
}

export type MatchFeedbackMetric = {
  ranker_version: string
  band: string
  precision_at_1: number | string | null
  precision_at_5: number | string | null
  confirmed_rate: number | string | null
  suggestions: number | string
  claims: number | string
  handovers: number | string
}

export async function readMatchFeedbackMetrics(actorId: string) {
  const sql = getDatabase()
  return (await sql`SELECT * FROM equista.read_match_feedback_metrics(${actorId})`) as MatchFeedbackMetric[]
}

export type MatchingReviewJob = {
  id: string
  report_id: string
  report_title: string | null
  revision: number
  model_version: string
  state: MatchingState
  attempt_count: number
  last_error: string | null
  updated_at: string
  can_replay: boolean
}

export async function listMatchingJobsForReview(input: {
  state: MatchingState
  page: number
  pageSize: number
}) {
  const { state, page, pageSize } = input
  const sql = getDatabase()
  return (await sql`
    SELECT job.id, job.report_id, job.revision, job.model_version, job.state,
      CASE WHEN NOT report.hidden THEN revision.title END AS report_title,
      job.attempt_count, job.last_error, job.updated_at::text,
      (job.state = 'failed' AND report.current_revision = job.revision
        AND report.status = 'Open' AND NOT report.hidden) AS can_replay
    FROM equista.matching_jobs AS job
    JOIN equista.reports AS report ON report.id = job.report_id
    LEFT JOIN equista.report_revisions AS revision
      ON revision.report_id = job.report_id AND revision.revision = job.revision
    WHERE job.state = ${state}
    ORDER BY job.updated_at DESC, job.id DESC
    LIMIT ${pageSize + 1} OFFSET ${(page - 1) * pageSize}
  `) as MatchingReviewJob[]
}

export async function queueMatchingJobReplay(actorId: string, id: string) {
  const sql = getDatabase()
  const [row] =
    await sql`SELECT equista.replay_matching_job(${actorId}, ${id}) AS accepted`
  return row.accepted === true
}
