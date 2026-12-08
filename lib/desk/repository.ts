import "server-only"

import { getDatabase } from "@/lib/db"

export type DeskLocation = { id: string; name: string; active: boolean }

type DeskItem = {
  id: string
  title: string
  summary: string
  locationId: string
  locationName: string
  receivedAt: Date | string
  held: boolean
  due: boolean
}

type DeskItemDetail = DeskItem & {
  ownerId: string
  handedInBy: string | null
  details: string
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
      SELECT r.id, rev.title, rev.safe_summary AS summary, l.id AS "locationId", l.name AS "locationName",
        d.received_at AS "receivedAt", d.ended_at IS NULL AS held, readiness.due
      FROM equista.desk_items d
      JOIN equista.reports r ON r.id = d.report_id
      JOIN equista.report_revisions rev ON (rev.report_id, rev.revision) = (r.id, r.current_revision)
      JOIN equista.desk_locations l ON l.id = d.location_id
      JOIN equista.profiles p ON p.id = ${actor} AND p.role = 'Custodian' AND p.deleted_at IS NULL
      CROSS JOIN LATERAL (
        SELECT d.ended_at IS NULL AND equista.desk_disposal_due(d.received_at) AND NOT EXISTS (
          SELECT 1 FROM equista.claims WHERE found_report_id = d.report_id AND status IN ('Pending', 'Approved')
        ) AS due
      ) readiness
      WHERE (${location}::uuid IS NULL OR l.id = ${location})
        AND (${search} = '' OR strpos(lower(rev.title || ' ' || rev.safe_summary), lower(${search})) > 0)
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
      SELECT r.id, r.owner_id AS "ownerId", r.status AS "reportStatus", rev.title, rev.safe_summary AS summary,
        rev.private_details AS details, c.name AS category, z.name AS zone, d.handed_in_by AS "handedInBy",
        l.id AS "locationId", l.name AS "locationName", d.received_at AS "receivedAt", d.ended_at IS NULL AS held,
        d.ended_at IS NULL AND equista.desk_disposal_due(d.received_at) AND NOT EXISTS (
          SELECT 1 FROM equista.claims WHERE found_report_id = r.id AND status IN ('Pending', 'Approved')
        ) AS due
      FROM equista.desk_items d
      JOIN equista.reports r ON r.id = d.report_id
      JOIN equista.report_revisions rev ON (rev.report_id, rev.revision) = (r.id, r.current_revision)
      JOIN equista.desk_locations l ON l.id = d.location_id
      JOIN equista.categories c ON c.id = rev.category_id
      JOIN equista.zones z ON z.id = rev.zone_id
      JOIN equista.profiles p ON p.id = ${actor} AND p.role = 'Custodian' AND p.deleted_at IS NULL
      WHERE d.report_id = ${id}
    `,
    sql`
      SELECT e.id::text, e.event, e.occurred_at AS at, actor.display_name AS actor,
        e.location_name AS location, e.note
      FROM equista.desk_custody_events e
      JOIN equista.profiles actor ON actor.id = e.actor_id
      JOIN equista.profiles p ON p.id = ${actor} AND p.role = 'Custodian' AND p.deleted_at IS NULL
      WHERE e.report_id = ${id} ORDER BY e.id DESC
    `,
  ])
  return item ? { item: item as DeskItemDetail, history: history as CustodyEvent[] } : null
}
