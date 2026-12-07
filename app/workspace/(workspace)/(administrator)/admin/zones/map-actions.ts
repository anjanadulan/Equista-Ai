"use server"

import { getTranslator } from "@/lib/i18n/server"
import { revalidatePath } from "next/cache"

import { campusMapShapes } from "@/components/workspace/campus-map-shapes"
import { readViewer } from "@/lib/auth/viewer"
import { getDatabase } from "@/lib/db"
import { isReportId } from "@/lib/reports/validation"

export async function saveZonePlacement(zone: string, shape: string) {
  const { t } = await getTranslator()
  if (
    !isReportId(zone) ||
    (shape !== "" && !campusMapShapes.some(({ id }) => id === shape))
  )
    return t("errors.validation.thisZoneSettingIsUnavailableReloadAnd")
  const { viewer } = await readViewer()
  if (viewer?.role !== "Administrator") return t("errors.validation.thisZoneSettingIsUnavailableReloadAnd")
  const sql = getDatabase()
  const [row] = await sql`
    SELECT equista.set_zone_map_shape(${viewer.id}, ${zone}, ${shape || null}) AS result
  `
  if (row.result === "duplicate") return t("errors.action.anotherActiveZoneUsesThatShape")
  if (row.result !== "saved") return t("errors.validation.thisZoneSettingIsUnavailableReloadAnd")
  revalidatePath("/workspace", "layout")
  return null
}

export async function changeZoneNeighbour(
  zone: string,
  neighbour: string,
  adjacent: boolean
) {
  const { t } = await getTranslator()
  if (
    !isReportId(zone) ||
    !isReportId(neighbour) ||
    zone === neighbour ||
    typeof adjacent !== "boolean"
  )
    return t("errors.validation.thisZoneSettingIsUnavailableReloadAnd")
  const { viewer } = await readViewer()
  if (viewer?.role !== "Administrator") return t("errors.validation.thisZoneSettingIsUnavailableReloadAnd")
  const sql = getDatabase()
  const [row] = await sql`
    SELECT equista.set_zone_neighbour(${viewer.id}, ${zone}, ${neighbour}, ${adjacent}) AS result
  `
  if (row.result !== "saved") return t("errors.validation.thisZoneSettingIsUnavailableReloadAnd")
  revalidatePath("/workspace", "layout")
  return null
}
