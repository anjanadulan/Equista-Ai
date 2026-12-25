import "server-only"

import { cache } from "react"
import { getDatabase } from "@/lib/db"
import type { PhotoVariant } from "@/lib/ownership/repository"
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
  /** "preview" is a strongly blurred stand-in, not the photo itself. */
  listingPhotoVariant: PhotoVariant | null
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
  listing_photo_variant: PhotoVariant | null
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
    listingPhotoVariant: row.listing_photo_variant,
  }
}

/** The matched report's photo, in the shape ItemArt and ItemDetails accept. */
export function matchPhoto(match: MatchSuggestion) {
  return match.listingPhotoRevision === null
    ? null
    : {
        reportId: match.listing.id,
        revision: match.listingPhotoRevision,
        variant: match.listingPhotoVariant,
      }
}

/**
 * The two reporters of an active match only get a blurred preview of each other's photo.
 * equista.report_photo_access decides, here and again when the photo is requested.
 */
async function querySuggestions(
  actor: string,
  reportId: string,
  candidateId: string | null
) {
  const sql = getDatabase()
  const rows = await sql`
    SELECT candidate_id, report_revision, score::float8, factors, listing_id, suggestions.kind,
      title, summary, category_id, category_name, zone_id, zone_name, event_date::text,
      EXISTS (SELECT 1 FROM equista.match_feedback
        WHERE candidate_id = suggestions.candidate_id AND actor_id = ${actor}
          AND verdict = 'confirmed') AS confirmed,
      CASE WHEN photo.variant IS NOT NULL THEN listing.current_revision END AS listing_photo_revision,
      photo.variant AS listing_photo_variant
    FROM equista.report_suggestions(${actor}, ${reportId}, ${candidateId}) AS suggestions
    JOIN equista.reports AS listing ON listing.id = suggestions.listing_id
    LEFT JOIN LATERAL equista.report_photo_access(${actor}, listing.id, listing.current_revision) AS photo ON true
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
