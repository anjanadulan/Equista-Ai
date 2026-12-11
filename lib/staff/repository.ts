import "server-only"

import { WORKFLOW_PAGE_SIZE } from "@/lib/claims/model"
import { getDatabase } from "@/lib/db"
import { PHOTO_FIRST_CATEGORY, PHOTO_FIRST_ZONE } from "@/lib/reports/photo-first"
import type { Account, ReportStatus } from "@/lib/workspace/model"
import type { SafeListing } from "@/lib/reports/model"

export type StaffAccount = Account & { roleRevision: number }

export type ModerationFilter = "visible" | "hidden"
export type ModerationRecord = SafeListing & {
  status: ReportStatus
  hidden: boolean
  visibilityRevision: number
  canModerate: boolean
  reason: string | null
}

export type StaffAuditEvent = {
  id: string
  actor: string | null
  actorId: string | null
  action: string
  subject: string
  subjectId: string
  at: string
  outcome: Record<string, string | number | boolean>
}

export async function listModeration(
  actorId: string,
  filter: ModerationFilter | null,
  page: number
) {
  const hidden = filter === null ? null : filter === "hidden"
  const sql = getDatabase()
  const rows = await sql`
    SELECT report.id, report.kind, report.status, report.hidden, report.moderation_reason AS reason,
      report.visibility_revision AS "visibilityRevision",
      (report.owner_id <> ${actorId}) AS "canModerate",
      report.title, report.safe_summary AS summary, report.category_id AS "categoryId", report.category_name AS "categoryName",
      report.zone_id AS "zoneId", report.zone_name AS "zoneName",
      (report.event_at AT TIME ZONE 'Asia/Colombo')::date::text AS "eventDate"
    FROM equista.current_reports AS report
    WHERE EXISTS (SELECT 1 FROM equista.profiles WHERE id = ${actorId} AND role = 'Custodian')
      AND (${hidden}::boolean IS NULL OR report.hidden = ${hidden})
    ORDER BY report.created_at DESC, report.id DESC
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
  limit = WORKFLOW_PAGE_SIZE
) {
  const sql = getDatabase()
  const rows = await sql`
    SELECT event.id::text, actor.display_name AS actor, event.actor_id AS "actorId",
      event.action, event.subject_type AS subject, event.subject_id AS "subjectId", event.occurred_at AS at,
      COALESCE((SELECT jsonb_object_agg(key, value)
        FROM jsonb_each(event.outcome) AS detail(key, value)
        WHERE key IN ('from', 'to', 'status', 'from_hidden', 'to_hidden', 'outcome',
          'linked_lost_verified', 'claim_id', 'active', 'kind', 'revision', 'job_id')
          AND jsonb_typeof(value) IN ('string', 'number', 'boolean')
      ), '{}'::jsonb) AS outcome
    FROM equista.audit_events AS event
    LEFT JOIN equista.profiles AS actor ON actor.id = event.actor_id
    WHERE EXISTS (SELECT 1 FROM equista.profiles WHERE id = ${actorId} AND role = 'Administrator')
    ORDER BY event.id DESC
    LIMIT ${limit + 1} OFFSET ${(page - 1) * limit}
  `
  return {
    events: rows.slice(0, limit) as StaffAuditEvent[],
    hasMore: rows.length > limit,
  }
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
  revision: number
}) {
  const sql = getDatabase()
  const [row] = await sql`
    SELECT equista.moderate_report(${input.actorId}, ${input.id}, ${input.hidden}, ${input.reason}, ${input.revision}) AS result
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
