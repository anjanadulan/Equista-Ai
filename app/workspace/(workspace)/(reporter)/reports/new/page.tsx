import { randomUUID } from "node:crypto"

import { ReportFormScreen } from "@/components/workspace/reports"
import { getCampusZones } from "@/components/workspace/campus-map-data"
import { requireViewer } from "@/lib/auth/viewer"
import { getReportTaxonomy } from "@/lib/reports/repository"
import { toCampusInput } from "@/lib/reports/validation"
import { PHOTO_FIRST_CATEGORY, PHOTO_FIRST_ZONE } from "@/lib/reports/photo-first"

export default async function Page() {
  await requireViewer("/workspace/reports/new", "Reporter")
  const [{ categories }, zones] = await Promise.all([getReportTaxonomy(), getCampusZones()])
  const id = randomUUID()
  return (
    <ReportFormScreen
      key={id}
      id={id}
      categories={categories}
      zones={zones}
      mapZones={zones}
      photoFirstEnabled={categories.some(item => item.active && item.id === PHOTO_FIRST_CATEGORY) &&
        zones.some(item => item.active && item.id === PHOTO_FIRST_ZONE)}
      latestEventAt={toCampusInput(new Date())}
    />
  )
}
