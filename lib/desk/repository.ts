import "server-only"

import { getDatabase } from "@/lib/db"
import { recordEvidenceView } from "@/lib/ownership/repository"

export type DeskLocation = { id: string; name: string; active: boolean }

type DeskItem = {
  id: string
  title: string
  summary: string
  locationId: string
  locationName: string
  receivedAt: Date | string
  held: boolean
  /** Held past the storage limit and nobody is claiming it. */
  due: boolean
  /** Full days since it arrived, up to the day it left. */
  days: number
  /** The most advanced open claim on the item. */
  claimStatus: "Pending" | "Approved" | null
}

type DeskItemDetail = DeskItem & {
  disposalDays: number
  /** Set when this person may see the clear photo. */
  photoRevision: number | null
  /** The open claim this person may work on. Null when there is none, or when they claim the item too. */
  claimId: string | null
  questionCount: number
  ownerId: string
  handedInBy: string | null
  /** The private staff note. Null for a custodian who claims the item too. */
  details: string | null
  category: string
  zone: string
  reportStatus: string
}

type CustodyEvent = {
  id: string
  event: "received" | "moved" | "released" | "disposed" | "donated"
  at: Date | string
  actor: string
  location: string
  note: string | null
}

export async function listDeskLocations(actor: string): Promise<DeskLocation[]> {
  const sql = getDatabase()
  return await sql`
    SELECT l.id, l.name, l.retired_at IS NULL AS active
    FROM equista.desk_locations l
    JOIN equista.profiles p ON p.id = ${actor}
      AND p.role IN ('Custodian', 'Administrator') AND p.deleted_at IS NULL
    ORDER BY l.retired_at IS NOT NULL, lower(l.name), l.id
  ` as DeskLocation[]
}

export async function listDeskItems(
  actor: string, search: string, location: string | null, view: "held" | "due" | "history"
) {
  const sql = getDatabase()
  const [items, [policy]] = await Promise.all([
    sql`
      SELECT r.id, r.title, r.safe_summary AS summary, l.id AS "locationId", l.name AS "locationName",
        d.received_at AS "receivedAt", d.ended_at IS NULL AS held, readiness.due,
        floor(extract(epoch FROM coalesce(d.ended_at, statement_timestamp()) - d.received_at) / 86400)::int AS days,
        (SELECT CASE WHEN equista.claim_instant_state(id) = 'contested' THEN 'Pending' ELSE status END
          FROM equista.claims WHERE found_report_id = r.id AND status IN ('Pending', 'Approved')
          ORDER BY status = 'Approved' DESC LIMIT 1) AS "claimStatus"
      FROM equista.desk_items d
      JOIN equista.current_reports r ON r.id = d.report_id
      JOIN equista.desk_locations l ON l.id = d.location_id
      JOIN equista.profiles p ON p.id = ${actor} AND p.role = 'Custodian' AND p.deleted_at IS NULL
      CROSS JOIN LATERAL (
        SELECT d.ended_at IS NULL AND equista.desk_disposal_due(d.received_at) AND NOT EXISTS (
          SELECT 1 FROM equista.claims WHERE found_report_id = d.report_id AND status IN ('Pending', 'Approved')
        ) AS due
      ) readiness
      WHERE (${location}::uuid IS NULL OR l.id = ${location})
        AND (${search} = '' OR strpos(lower(r.title || ' ' || r.safe_summary), lower(${search})) > 0)
        AND CASE ${view}::text WHEN 'due' THEN readiness.due
          WHEN 'history' THEN d.ended_at IS NOT NULL ELSE d.ended_at IS NULL END
      ORDER BY lower(l.name), l.id, d.received_at DESC, r.id
    `,
    sql`SELECT desk_disposal_days AS days FROM equista.settings WHERE singleton`,
  ])
  return { items: items as DeskItem[], disposalDays: policy.days as number }
}

export async function getDeskItem(actor: string, id: string) {
  const sql = getDatabase()
  const [[item], history] = await Promise.all([
    sql`
      SELECT r.id, r.owner_id AS "ownerId", r.status AS "reportStatus", r.title, r.safe_summary AS summary,
        CASE WHEN equista.may_edit_ownership_details(p.id, r.id) THEN r.private_details END AS details, r.category_name AS category, r.zone_name AS zone, d.handed_in_by AS "handedInBy",
        l.id AS "locationId", l.name AS "locationName", d.received_at AS "receivedAt", d.ended_at IS NULL AS held,
        d.ended_at IS NULL AND equista.desk_disposal_due(d.received_at) AND NOT EXISTS (
          SELECT 1 FROM equista.claims WHERE found_report_id = r.id AND status IN ('Pending', 'Approved')
        ) AS due,
        floor(extract(epoch FROM coalesce(d.ended_at, statement_timestamp()) - d.received_at) / 86400)::int AS days,
        (SELECT desk_disposal_days FROM equista.settings WHERE singleton) AS "disposalDays",
        (SELECT r.revision FROM equista.report_photo_access(p.id, r.id, r.revision) WHERE variant = 'clear') AS "photoRevision",
        (SELECT CASE WHEN equista.claim_instant_state(id) = 'contested' THEN 'Pending' ELSE status END
          FROM equista.claims WHERE found_report_id = r.id AND status IN ('Pending', 'Approved')
          ORDER BY status = 'Approved' DESC LIMIT 1) AS "claimStatus",
        (SELECT id FROM equista.claims WHERE found_report_id = r.id AND status IN ('Pending', 'Approved')
          AND NOT equista.claim_review_conflict(p.id, id)
          ORDER BY status = 'Approved' DESC, created_at LIMIT 1) AS "claimId",
        coalesce((SELECT detail_count FROM equista.ownership_details WHERE report_id = r.id), 0) AS "questionCount"
      FROM equista.desk_items d
      JOIN equista.current_reports r ON r.id = d.report_id
      JOIN equista.desk_locations l ON l.id = d.location_id
      JOIN equista.profiles p ON p.id = ${actor} AND p.role = 'Custodian' AND p.deleted_at IS NULL
      WHERE d.report_id = ${id}
    `,
    sql`
      SELECT e.id::text, e.event, e.occurred_at AS at, actor.display_name AS actor,
        e.location_name AS location, e.note
      FROM equista.desk_custody_events e
      JOIN equista.profiles actor ON actor.id = e.actor_id
      JOIN equista.profiles p ON p.id = ${actor} AND p.role = 'Custodian' AND p.deleted_at IS NULL
      WHERE e.report_id = ${id} ORDER BY e.id
    `,
  ])
  if (!item) return null
  if (item.details && item.ownerId !== actor)
    await recordEvidenceView(actor, id, "desk_note_opened")
  return { item: item as DeskItemDetail, history: history as CustodyEvent[] }
}

export async function selectClaimantHandoverCode(actor: string, id: string, keyHex: string) {
  const sql = getDatabase()
  const [row] = await sql`
    SELECT pin, token, expires_at AS "expiresAt"
    FROM equista.desk_handover_code_for_claimant(${actor}, ${id}, decode(${keyHex}, 'hex'))
  `
  return (row as { pin: string; token: string; expiresAt: string | Date } | undefined) ?? null
}

export async function selectHandoverScan(actor: string, token: string, keyHex: string) {
  const sql = getDatabase()
  const [row] = await sql`
    SELECT id, pin FROM equista.desk_handover_scan(${actor}, ${token}, decode(${keyHex}, 'hex'))
  `
  return (row as { id: string; pin: string } | undefined) ?? null
}

export async function runRecordDeskEvent(input: {
  actorId: string
  id: string
  event: string
  location: string | null
  note: string
}) {
  const sql = getDatabase()
  const [row] = await sql`
    SELECT equista.record_desk_event(${input.actorId}, ${input.id}, ${input.event}, ${input.location}, ${input.note}) AS result
  `
  return row.result as string
}

/** Where a found item is, and whether this custodian may record that it arrived. */
export async function getDeskState(actor: string, id: string) {
  const sql = getDatabase()
  const [row] = await sql`
    SELECT l.name AS "deskPlace", d.report_id IS NULL AND r.status = 'Open' AND NOT r.hidden
      AND equista.may_receive_item(p.id, r.id) AS receivable
    FROM equista.reports r
    JOIN equista.profiles p ON p.id = ${actor} AND p.role = 'Custodian' AND p.deleted_at IS NULL
    LEFT JOIN equista.desk_items d ON d.report_id = r.id AND d.ended_at IS NULL
    LEFT JOIN equista.desk_locations l ON l.id = d.location_id
    WHERE r.id = ${id} AND r.kind = 'Found'
  `
  return (row as { deskPlace: string | null; receivable: boolean } | undefined) ?? null
}

export async function runReceiveDeskItem(actorId: string, id: string, location: string) {
  const sql = getDatabase()
  const [row] = await sql`SELECT equista.receive_desk_item(${actorId}, ${id}, ${location}) AS result`
  return row.result as string
}

export async function runManageDeskLocation(input: {
  actorId: string
  id: string
  action: string
  name: string
}) {
  const sql = getDatabase()
  const [row] = await sql`
    SELECT equista.manage_desk_location(${input.actorId}, ${input.id}, ${input.action}, ${input.name}) AS result
  `
  return row.result as string
}
