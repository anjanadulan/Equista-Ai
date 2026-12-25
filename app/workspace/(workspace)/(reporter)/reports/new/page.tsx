import { randomUUID } from "node:crypto"

import { getCampusZones } from "@/components/workspace/campus-map-data"
import { readKind, stepHref } from "@/components/workspace/report-form-model"
import { NewReportScreen } from "@/components/workspace/reports"
import { requireViewer } from "@/lib/auth/viewer"
import { titled } from "@/lib/i18n/server"
import { photoAssistConfig } from "@/lib/photo-assist/provider"
import { PHOTO_FIRST_CATEGORY, PHOTO_FIRST_ZONE } from "@/lib/reports/photo-first"
import { getReportTaxonomy } from "@/lib/reports/repository"
import { toCampusInput } from "@/lib/reports/validation"

export const generateMetadata = titled("reports.reportAnItem")

export default async function Page({ searchParams }: {
  searchParams: Promise<{ kind?: string | string[] }>
}) {
  const { kind: asked } = await searchParams
  const kind = readKind(typeof asked === "string" ? asked : null)
  // The choice made before signing in is still made after it.
  await requireViewer(kind ? stepHref(kind, 0) : "/workspace/reports/new", "Reporter")
  // The built-in rows are loaded only to see whether this database accepts photo-only reports.
  const [{ categories }, zones] = await Promise.all([
    getReportTaxonomy({ includeSystem: true }),
    getCampusZones({ includeSystem: true }),
  ])
  const active = (items: { id: string; active: boolean }[], id: string) =>
    items.some((item) => item.active && item.id === id)
  return (
    <NewReportScreen
      id={randomUUID()}
      categories={categories}
      zones={zones}
      photoFirstEnabled={active(categories, PHOTO_FIRST_CATEGORY) && active(zones, PHOTO_FIRST_ZONE)}
      photoAssist={photoAssistConfig() !== null}
      now={toCampusInput(new Date())}
    />
  )
}
