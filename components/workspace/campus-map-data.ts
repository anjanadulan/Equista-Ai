import "server-only"

import { getDatabase } from "@/lib/db"
import type { TaxonomyItem } from "@/lib/workspace/model"
import type { CampusShapeId } from "./campus-map-shapes"

export type CampusZone = TaxonomyItem & { mapShapeId: CampusShapeId | null }
export type ZoneLink = { zoneA: string; zoneB: string }

export async function getCampusZones() {
  const sql = getDatabase()
  return (await sql`
    SELECT id, name, retired_at IS NULL AS active, map_shape_id AS "mapShapeId"
    FROM equista.zones ORDER BY name, id
  `) as CampusZone[]
}

export async function listZoneLinks() {
  const sql = getDatabase()
  return (await sql`
    SELECT zone_a AS "zoneA", zone_b AS "zoneB" FROM equista.zone_adjacency
    ORDER BY zone_a, zone_b
  `) as ZoneLink[]
}
