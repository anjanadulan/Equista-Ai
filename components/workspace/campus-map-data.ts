import "server-only"

import { getDatabase } from "@/lib/db"
import { SYSTEM_TAXONOMY_IDS } from "@/lib/reports/photo-first"
import type { TaxonomyItem } from "@/lib/workspace/model"
import type { CampusShapeId } from "./campus-map-shapes"

export type CampusZone = TaxonomyItem & { mapShapeId: CampusShapeId | null }
export type ZoneLink = { zoneA: string; zoneB: string }

/** Zones with their map shapes. The built-in photo-only zone is left out unless `includeSystem` is set. */
export async function getCampusZones({ includeSystem = false } = {}) {
  const sql = getDatabase()
  const zones = (await sql`
    SELECT id, name, retired_at IS NULL AS active, map_shape_id AS "mapShapeId"
    FROM equista.zones ORDER BY name, id
  `) as CampusZone[]
  return includeSystem ? zones : zones.filter((zone) => !SYSTEM_TAXONOMY_IDS.has(zone.id))
}

export async function listZoneLinks() {
  const sql = getDatabase()
  return (await sql`
    SELECT zone_a AS "zoneA", zone_b AS "zoneB" FROM equista.zone_adjacency
    ORDER BY zone_a, zone_b
  `) as ZoneLink[]
}
