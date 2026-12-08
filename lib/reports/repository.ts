import "server-only"

import { getDatabase } from "@/lib/db"
import type { ItemKind, TaxonomyItem } from "@/lib/workspace/model"

import { LISTING_PAGE_SIZE } from "./model"
import type {
  ListingFilters,
  OwnedReport,
  OwnedReportSummary,
  PhotoMode,
  SafeListing,
} from "./model"
import { isReportId } from "./validation"

export async function getReportTaxonomy() {
  const sql = getDatabase()
  const [categories, zones] = await Promise.all([
    sql`SELECT id, name, retired_at IS NULL AS active FROM equista.categories ORDER BY name, id`,
    sql`SELECT id, name, retired_at IS NULL AS active FROM equista.zones ORDER BY name, id`,
  ])
  return {
    categories: categories as TaxonomyItem[],
    zones: zones as TaxonomyItem[],
  }
}

export async function listOwnedReports(
  ownerId: string
): Promise<OwnedReportSummary[]> {
  const sql = getDatabase()
  const rows = await sql`
    SELECT report.id, report.kind, report.status, report.hidden, report.title,
      report.category_name AS "categoryName", report.zone_name AS "zoneName"
    FROM equista.current_reports AS report
    WHERE report.owner_id = ${ownerId}
    ORDER BY report.created_at DESC, report.id
  `
  return rows as OwnedReportSummary[]
}

export async function getOwnedReport(
  ownerId: string,
  id: string
): Promise<OwnedReport | null> {
  if (!isReportId(id)) return null
  const sql = getDatabase()
  const [row] = await sql`
    SELECT report.id, report.kind, report.status, report.hidden, report.title, report.safe_summary AS summary,
      report.category_name AS "categoryName", report.zone_name AS "zoneName", report.event_at AS "eventAt",
      report.category_id AS "categoryId", report.zone_id AS "zoneId", report.revision,
      report.private_details AS details, equista.report_has_approved_claim(report.id) AS locked,
      photo.report_id IS NOT NULL AS "hasPhoto",
      coalesce(photo.matching_approval_model = equista.matching_model_version(), false)
        AS "photoMatchingApproved",
      job.state AS "matchingState"
    FROM equista.current_reports AS report
    LEFT JOIN equista.report_photos AS photo
      ON (photo.report_id, photo.revision) = (report.id, report.revision)
    LEFT JOIN equista.matching_jobs AS job
      ON (job.report_id, job.revision) = (report.id, report.revision)
      AND job.model_version = equista.matching_model_version()
    WHERE report.id = ${id} AND report.owner_id = ${ownerId}
  `
  return row
    ? ({ ...row, eventAt: new Date(row.eventAt).toISOString() } as OwnedReport)
    : null
}

export async function getOwnedCurrentPhoto(
  ownerId: string,
  reportId: string,
  revision: number
) {
  const sql = getDatabase()
  const [row] = await sql`
    SELECT object_key AS "objectKey", content_type AS "contentType"
    FROM equista.owned_report_photo(${ownerId}, ${reportId}, ${revision})
  `
  return row as { objectKey: string; contentType: string } | undefined
}

export async function countOpenOwnedReports(ownerId: string) {
  const sql = getDatabase()
  const [row] = await sql`
    SELECT count(*)::int AS count FROM equista.reports
    WHERE owner_id = ${ownerId} AND status = 'Open'
  `
  return row.count as number
}

async function findListings(options: {
  q?: string
  kind?: ListingFilters["kind"]
  category?: string
  zone?: string
  id?: string
  limit: number
  offset?: number
}): Promise<SafeListing[]> {
  const sql = getDatabase()
  const rows = await sql`
    SELECT id, kind, title, safe_summary AS summary, category_id AS "categoryId",
      category_name AS "categoryName", zone_id AS "zoneId", zone_name AS "zoneName",
      event_date::text AS "eventDate"
    FROM equista.search_listings(
      ${options.q || ""}, ${options.kind || null}, ${options.category || null},
      ${options.zone || null}, ${options.id || null}, ${options.limit}, ${options.offset ?? 0}
    )
  `
  return rows as SafeListing[]
}

export async function searchListings(filters: ListingFilters) {
  if (filters.invalid) return { listings: [], hasMore: false }
  const rows = await findListings({
    ...filters,
    limit: LISTING_PAGE_SIZE + 1,
    offset: (filters.page - 1) * LISTING_PAGE_SIZE,
  })
  return {
    listings: rows.slice(0, LISTING_PAGE_SIZE),
    hasMore: rows.length > LISTING_PAGE_SIZE,
  }
}

export async function getListing(id: string) {
  if (!isReportId(id)) return null
  const [listing] = await findListings({ id, limit: 1 })
  return listing ?? null
}

export function getRecentFoundListings() {
  return findListings({ kind: "Found", limit: 3 })
}

export async function ownsReport(ownerId: string, id: string) {
  if (!isReportId(id)) return false
  const sql = getDatabase()
  const [row] = await sql`
    SELECT EXISTS (SELECT 1 FROM equista.reports WHERE id = ${id} AND owner_id = ${ownerId}) AS owned
  `
  return row.owned === true
}

export type ReportSaveRow = { result: string; photo_used: boolean | null }

export async function saveDeskIntake(input: {
  actorId: string
  id: string
  title: string
  summary: string
  details: string
  categoryId: string
  zoneId: string
  eventAt: string | null
  photoMode: PhotoMode
  photoKey: string | null
  photoSize: number | null
  photoMatchingApproved: boolean | null
  embeddingVersion: string
  locationId: string
  handedInBy: string
}): Promise<ReportSaveRow> {
  const {
    actorId,
    id,
    title,
    summary,
    details,
    categoryId,
    zoneId,
    eventAt,
    photoMode,
    photoKey,
    photoSize,
    photoMatchingApproved,
    embeddingVersion,
    locationId,
    handedInBy,
  } = input
  const sql = getDatabase()
  const [row] = await sql`
      SELECT result, photo_used FROM equista.save_desk_intake(
        ${actorId}, ${id}, ${title}, ${summary}, ${details}, ${categoryId}, ${zoneId}, ${eventAt},
        ${photoMode}, ${photoKey}, ${photoSize},
        ${photoMatchingApproved}, ${embeddingVersion}, ${locationId}, ${handedInBy}
      )
    `
  return row as ReportSaveRow
}

export async function saveReportWithMatchingConsent(input: {
  actorId: string
  id: string
  expectedRevision: number | null
  kind: ItemKind
  title: string
  summary: string
  details: string
  categoryId: string
  zoneId: string
  eventAt: string | null
  photoMode: PhotoMode
  photoKey: string | null
  photoSize: number | null
  photoMatchingApproved: boolean | null
  embeddingVersion: string
}): Promise<ReportSaveRow> {
  const {
    actorId,
    id,
    expectedRevision,
    kind,
    title,
    summary,
    details,
    categoryId,
    zoneId,
    eventAt,
    photoMode,
    photoKey,
    photoSize,
    photoMatchingApproved,
    embeddingVersion,
  } = input
  const sql = getDatabase()
  const [row] = await sql`
      SELECT result, photo_used FROM equista.save_report_with_matching_consent(
        ${actorId}, ${id}, ${expectedRevision}, ${kind}, ${title}, ${summary}, ${details},
        ${categoryId}, ${zoneId}, ${eventAt}, ${photoMode}, ${photoKey}, ${photoSize},
        ${photoMatchingApproved}, ${embeddingVersion}
      )
    `
  return row as ReportSaveRow
}

export async function transitionReport(
  actorId: string,
  id: string,
  revision: number,
  status: "Closed" | "Cancelled"
): Promise<string> {
  const sql = getDatabase()
  const [row] = await sql`
      SELECT equista.transition_report(${actorId}, ${id}, ${revision}, ${status}) AS result
    `
  return row.result as string
}
