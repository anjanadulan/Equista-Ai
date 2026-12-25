import "server-only"

import { WORKFLOW_PAGE_SIZE } from "@/lib/claims/model"
import { getDatabase } from "@/lib/db"
import type { ListingReason } from "@/lib/language/listing-rules"
import { PHOTO_FIRST_CATEGORY, PHOTO_FIRST_ZONE } from "@/lib/reports/photo-first"
import type { Account, ReportStatus } from "@/lib/workspace/model"
import type { SafeListing } from "@/lib/reports/model"

export type StaffAccount = Account & { roleRevision: number }

export type ModerationFilter = "all" | "visible" | "hidden" | "closed"
export type ModerationRecord = SafeListing & {
  status: ReportStatus
  hidden: boolean
  visibilityRevision: number
  canModerate: boolean
  /** What a custodian wrote. Null when nobody wrote anything. */
  reason: string | null
  revision: number
  /** What our rules found in the public text, while no custodian has looked at it. */
  reasons: ListingReason[] | null
}

/** Stored instead of a written reason when a custodian presses one of the two quick buttons. */
export const QUICK_REASON = "checked-by-staff"

export const AUDIT_SUBJECTS = ["report", "claim", "handover", "profile", "category", "zone"] as const
export type AuditFilter = { subject?: (typeof AUDIT_SUBJECTS)[number]; person?: string }

export type StaffAuditEvent = {
  id: string
  actor: string | null
  actorId: string | null
  action: string
  subject: string
  subjectId: string
  at: string
  outcome: Record<string, string | number | boolean>
  /** The item it is about. Only text that is or was public: a hidden listing has no title here. */
  item: { id: string; title: string | null; listed: boolean } | null
}

/** Without a filter: only the listings that need a person, hidden ones first. */
export async function listModeration(
  actorId: string,
  filter: ModerationFilter | null,
  page: number
) {
  const closed = filter === "closed"
  const hidden = filter === "visible" || filter === "hidden" ? filter === "hidden" : null
  const sql = getDatabase()
  const rows = await sql`
    SELECT report.id, report.kind, report.status, report.hidden, report.revision,
      CASE WHEN report.moderation_reason NOT IN ('automatic-check', ${QUICK_REASON})
        THEN report.moderation_reason END AS reason,
      CASE WHEN waiting.id IS NOT NULL THEN (SELECT checked.reasons FROM equista.listing_checks AS checked
        WHERE (checked.report_id, checked.revision) = (report.id, report.revision)) END AS reasons,
      report.visibility_revision AS "visibilityRevision",
      (report.owner_id <> ${actorId}) AS "canModerate",
      report.title, report.safe_summary AS summary, report.category_id AS "categoryId", report.category_name AS "categoryName",
      report.zone_id AS "zoneId", report.zone_name AS "zoneName",
      (report.event_at AT TIME ZONE 'Asia/Colombo')::date::text AS "eventDate"
    FROM equista.current_reports AS report
    LEFT JOIN equista.listings_to_check AS waiting ON waiting.id = report.id
    WHERE EXISTS (SELECT 1 FROM equista.profiles WHERE id = ${actorId} AND role = 'Custodian')
      AND (report.status <> 'Open') = ${closed}::boolean
      AND (${hidden}::boolean IS NULL OR report.hidden = ${hidden})
      AND (${filter !== null}::boolean OR waiting.id IS NOT NULL)
    ORDER BY (${filter === null}::boolean AND report.hidden) DESC, report.created_at DESC, report.id DESC
    LIMIT ${WORKFLOW_PAGE_SIZE + 1} OFFSET ${(page - 1) * WORKFLOW_PAGE_SIZE}
  `
  return {
    reports: rows.slice(0, WORKFLOW_PAGE_SIZE) as ModerationRecord[],
    hasMore: rows.length > WORKFLOW_PAGE_SIZE,
  }
}

export async function listStaffAccounts(actorId: string, page: number) {
  const sql = getDatabase()
  const rows = await sql`
    SELECT id, display_name AS name, email, role, role_revision AS "roleRevision"
    FROM equista.staff_directory(${actorId})
    ORDER BY display_name, id
    LIMIT ${WORKFLOW_PAGE_SIZE + 1} OFFSET ${(page - 1) * WORKFLOW_PAGE_SIZE}
  `
  return {
    accounts: rows.slice(0, WORKFLOW_PAGE_SIZE) as StaffAccount[],
    hasMore: rows.length > WORKFLOW_PAGE_SIZE,
  }
}

export async function listAuditEvents(
  actorId: string,
  page = 1,
  limit = WORKFLOW_PAGE_SIZE,
  { subject, person }: AuditFilter = {}
) {
  const sql = getDatabase()
  const rows = await sql`
    WITH event AS (
      SELECT * FROM equista.audit_events
      WHERE EXISTS (SELECT 1 FROM equista.profiles WHERE id = ${actorId} AND role = 'Administrator')
        AND (${subject ?? null}::text IS NULL OR subject_type = ${subject ?? null})
        AND (${person ?? null}::uuid IS NULL OR actor_id = ${person ?? null}::uuid)
      ORDER BY id DESC
      LIMIT ${limit + 1} OFFSET ${(page - 1) * limit}
    )
    SELECT event.id::text, actor.display_name AS actor, event.actor_id AS "actorId",
      event.action, event.subject_type AS subject, event.subject_id AS "subjectId", event.occurred_at AS at,
      COALESCE((SELECT jsonb_object_agg(key, value)
        FROM jsonb_each(event.outcome) AS detail(key, value)
        WHERE key IN ('from', 'to', 'status', 'from_hidden', 'to_hidden', 'outcome',
          'linked_lost_verified', 'claim_id', 'active', 'kind', 'revision', 'job_id', 'reasons', 'rules')
          AND jsonb_typeof(value) IN ('string', 'number', 'boolean')
      ), '{}'::jsonb) AS outcome,
      CASE WHEN report.id IS NOT NULL THEN jsonb_build_object(
        'id', report.id,
        'title', CASE WHEN NOT report.hidden THEN report.title END,
        'listed', report.status = 'Open' AND NOT report.hidden
      ) END AS item
    FROM event
    LEFT JOIN equista.profiles AS actor ON actor.id = event.actor_id
    LEFT JOIN equista.claims AS claim ON event.subject_type = 'claim' AND claim.id = event.subject_id
    LEFT JOIN equista.handovers AS handover ON event.subject_type = 'handover' AND handover.id = event.subject_id
    LEFT JOIN equista.current_reports AS report ON report.id = CASE event.subject_type
      WHEN 'report' THEN event.subject_id
      WHEN 'claim' THEN claim.found_report_id
      WHEN 'handover' THEN handover.found_report_id
    END
    ORDER BY event.id DESC
  `
  return {
    events: rows.slice(0, limit) as StaffAuditEvent[],
    hasMore: rows.length > limit,
  }
}

/** Everyone with an entry in the activity log. Deleted accounts share one name, so they are left out. */
export async function listAuditPeople(actorId: string) {
  const sql = getDatabase()
  return (await sql`
    SELECT id, display_name AS name
    FROM equista.profiles
    WHERE deleted_at IS NULL
      AND id IN (SELECT actor_id FROM equista.audit_events)
      AND EXISTS (SELECT 1 FROM equista.profiles WHERE id = ${actorId} AND role = 'Administrator')
    ORDER BY lower(display_name), id
  `) as { id: string; name: string }[]
}

export async function getAdminCounts(actorId: string) {
  const sql = getDatabase()
  const [row] = await sql`
    SELECT
      (SELECT count(*)::int FROM equista.staff_directory(${actorId})) AS staff,
      (SELECT count(*)::int FROM equista.categories
        WHERE retired_at IS NULL AND id <> ${PHOTO_FIRST_CATEGORY}::uuid) AS categories,
      (SELECT count(*)::int FROM equista.zones
        WHERE retired_at IS NULL AND id <> ${PHOTO_FIRST_ZONE}::uuid) AS zones,
      (SELECT count(*)::int FROM equista.audit_events) AS audit
    WHERE EXISTS (SELECT 1 FROM equista.profiles WHERE id = ${actorId} AND role = 'Administrator')
  `
  return (
    (row as
      | { staff: number; categories: number; zones: number; audit: number }
      | undefined) ?? { staff: 0, categories: 0, zones: 0, audit: 0 }
  )
}

export async function runModerateReport(input: {
  actorId: string
  id: string
  hidden: boolean
  reason: string
  visibilityRevision: number
  revision: number
}) {
  const sql = getDatabase()
  const [row] = await sql`
    SELECT equista.review_listing(${input.actorId}, ${input.id}, ${input.hidden}, ${input.reason},
      ${input.visibilityRevision}, ${input.revision}) AS result
  `
  return row.result as string
}

export async function runAssignStaffRole(input: {
  actorId: string
  target: string
  role: string
  revision: number
}) {
  const sql = getDatabase()
  const [row] =
    await sql`SELECT equista.assign_staff_role(${input.actorId}, ${input.target}, ${input.role}, ${input.revision}) AS result`
  return row.result as string
}

export async function runManageTaxonomy(input: {
  actorId: string
  kind: string
  id: string
  command: string
  name: string
}) {
  const sql = getDatabase()
  const [row] = await sql`
    SELECT equista.manage_taxonomy(${input.actorId}, ${input.kind}, ${input.id}, ${input.command}, ${input.name}) AS result
  `
  return row.result as string
}

/** Categories that may approve clear claims at once. The photo-only one is missing on purpose. */
export async function readInstantCategories() {
  const sql = getDatabase()
  const rows = await sql`
    SELECT id, instant_approval AS allowed FROM equista.categories
    WHERE slug <> 'photo-first-uncategorized' AND retired_at IS NULL
  `
  return new Map(rows.map(({ id, allowed }) => [id as string, allowed as boolean]))
}

export async function setInstantApproval(actorId: string, category: string, allowed: boolean) {
  const sql = getDatabase()
  const [row] = await sql`
    SELECT equista.set_category_instant_approval(${actorId}, ${category}, ${allowed}) AS result
  `
  return row.result as string
}

export async function setZoneMapShape(
  actorId: string,
  zone: string,
  shape: string | null
) {
  const sql = getDatabase()
  const [row] = await sql`
    SELECT equista.set_zone_map_shape(${actorId}, ${zone}, ${shape}) AS result
  `
  return row.result as string
}

export async function setZoneNeighbour(
  actorId: string,
  zone: string,
  neighbour: string,
  adjacent: boolean
) {
  const sql = getDatabase()
  const [row] = await sql`
    SELECT equista.set_zone_neighbour(${actorId}, ${zone}, ${neighbour}, ${adjacent}) AS result
  `
  return row.result as string
}
