import "server-only"

import { cache } from "react"
import { getDatabase } from "@/lib/db"
import type { SafeListing } from "@/lib/reports/model"
import { isReportId } from "@/lib/reports/validation"
import type { MatchFactors } from "./model"

export type MatchSuggestion = {
  id: string
  reportRevision: number
  score: number
  factors: MatchFactors
  listing: SafeListing
}

type SuggestionRow = {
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
}

function suggestion(row: SuggestionRow): MatchSuggestion {
  return {
    id: row.candidate_id,
    reportRevision: row.report_revision,
    score: row.score,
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
  }
}

export async function listReportSuggestions(actor: string, reportId: string) {
  if (!isReportId(reportId)) return []
  const sql = getDatabase()
  const rows = await sql`
    SELECT candidate_id, report_revision, score::float8, factors, listing_id, kind,
      title, summary, category_id, category_name, zone_id, zone_name, event_date::text
    FROM equista.report_suggestions(${actor}, ${reportId})
    ORDER BY score DESC, listing_id
    LIMIT 5
  `
  return (rows as SuggestionRow[]).map(suggestion)
}

export async function getReportSuggestion(
  actor: string,
  reportId: string,
  id: string
) {
  if (!isReportId(reportId) || !isReportId(id)) return null
  const sql = getDatabase()
  const [row] = await sql`
    SELECT candidate_id, report_revision, score::float8, factors, listing_id, kind,
      title, summary, category_id, category_name, zone_id, zone_name, event_date::text
    FROM equista.report_suggestions(${actor}, ${reportId}, ${id})
  `
  return row ? suggestion(row as SuggestionRow) : null
}

export const INBOX_PAGE_SIZE = 24

export type MatchAlert = {
  id: string
  candidateId: string
  reportId: string
  title: string
  at: string
  read: boolean
}

export async function listMatchAlerts(actor: string, page: number) {
  const sql = getDatabase()
  const rows = await sql`
    SELECT id, candidate_id AS "candidateId", report_id AS "reportId",
      listing_title AS title, created_at::text AS at, read_at IS NOT NULL AS read
    FROM equista.active_match_alerts
    WHERE recipient_id = ${actor}
    ORDER BY created_at DESC, id DESC
    LIMIT ${INBOX_PAGE_SIZE + 1} OFFSET ${(page - 1) * INBOX_PAGE_SIZE}
  `
  return {
    alerts: rows.slice(0, INBOX_PAGE_SIZE) as MatchAlert[],
    hasMore: rows.length > INBOX_PAGE_SIZE,
  }
}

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
    (row as Pick<MatchAlert, "reportId" | "candidateId"> | undefined) ?? null
  )
}
