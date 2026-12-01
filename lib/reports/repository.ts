import "server-only"

import { getDatabase } from "@/lib/db"
import type { TaxonomyItem } from "@/lib/workspace/model"

import { LISTING_PAGE_SIZE } from "./model"
import type {
  ListingFilters,
  OwnedReport,
  OwnedReportSummary,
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
    SELECT report.id, report.kind, report.status, report.hidden, rev.title,
      category.name AS "categoryName", zone.name AS "zoneName"
    FROM equista.reports AS report
    JOIN equista.report_revisions AS rev
      ON (rev.report_id, rev.revision) = (report.id, report.current_revision)
    JOIN equista.categories AS category ON category.id = rev.category_id
    JOIN equista.zones AS zone ON zone.id = rev.zone_id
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
    SELECT report.id, report.kind, report.status, report.hidden, rev.title, rev.safe_summary AS summary,
      category.name AS "categoryName", zone.name AS "zoneName", rev.event_at AS "eventAt",
      rev.category_id AS "categoryId", rev.zone_id AS "zoneId", rev.revision,
      rev.private_details AS details, equista.report_has_approved_claim(report.id) AS locked,
      photo.report_id IS NOT NULL AS "hasPhoto",
      coalesce(photo.matching_approved AND photo.matching_approval_model = equista.matching_clip_version(), false)
        AS "photoMatchingApproved",
      job.state AS "matchingState"
    FROM equista.reports AS report
    JOIN equista.report_revisions AS rev
      ON (rev.report_id, rev.revision) = (report.id, report.current_revision)
    JOIN equista.categories AS category ON category.id = rev.category_id
    JOIN equista.zones AS zone ON zone.id = rev.zone_id
    LEFT JOIN equista.report_photos AS photo
      ON (photo.report_id, photo.revision) = (report.id, report.current_revision)
    LEFT JOIN equista.matching_jobs AS job
      ON (job.report_id, job.revision) = (report.id, report.current_revision)
      AND job.clip_version = equista.matching_clip_version()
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
