"use server"

import { revalidatePath } from "next/cache"

import { campusMapShapes } from "@/components/workspace/campus-map-shapes"
import { readViewer } from "@/lib/auth/viewer"
import { getDatabase } from "@/lib/db"
import { isReportId } from "@/lib/reports/validation"

const unavailable = "This zone setting is unavailable. Reload and try again."

export async function saveZonePlacement(zone: string, shape: string) {
  if (
    !isReportId(zone) ||
    (shape !== "" && !campusMapShapes.some(({ id }) => id === shape))
  )
    return unavailable
  const { viewer } = await readViewer()
  if (viewer?.role !== "Administrator") return unavailable
  const sql = getDatabase()
  const [row] = await sql`
    SELECT equista.set_zone_map_shape(${viewer.id}, ${zone}, ${shape || null}) AS result
  `
  if (row.result === "duplicate") return "Another active zone uses that shape."
  if (row.result !== "saved") return unavailable
  revalidatePath("/workspace", "layout")
  return null
}

export async function changeZoneNeighbour(
  zone: string,
  neighbour: string,
  adjacent: boolean
) {
  if (
    !isReportId(zone) ||
    !isReportId(neighbour) ||
    zone === neighbour ||
    typeof adjacent !== "boolean"
  )
    return unavailable
  const { viewer } = await readViewer()
  if (viewer?.role !== "Administrator") return unavailable
  const sql = getDatabase()
  const [row] = await sql`
    SELECT equista.set_zone_neighbour(${viewer.id}, ${zone}, ${neighbour}, ${adjacent}) AS result
  `
  if (row.result !== "saved") return unavailable
  revalidatePath("/workspace", "layout")
  return null
}
