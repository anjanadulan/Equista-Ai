import { titled } from "@/lib/i18n/server"
import { randomUUID } from "node:crypto"

import { ReportFormScreen } from "@/components/workspace/reports"
import { getCampusZones } from "@/components/workspace/campus-map-data"
import { requireViewer } from "@/lib/auth/viewer"
import { getReportTaxonomy } from "@/lib/reports/repository"
import { toCampusInput } from "@/lib/reports/validation"
import { PHOTO_FIRST_CATEGORY, PHOTO_FIRST_ZONE } from "@/lib/reports/photo-first"

export const generateMetadata = titled("reports.reportAnItem")

export default async function Page() {
  await requireViewer("/workspace/reports/new", "Reporter")
  // The form needs the photo-only rows: it detects photo-first support and keeps an edited report's values.
  const [{ categories }, zones] = await Promise.all([
    getReportTaxonomy({ includeSystem: true }),
    getCampusZones({ includeSystem: true }),
  ])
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
