import { notFound } from "next/navigation"

import { ReportFormScreen } from "@/components/workspace/reports"
import { getCampusZones } from "@/components/workspace/campus-map-data"
import { Feedback } from "@/components/workspace/ui"
import { requireViewer } from "@/lib/auth/viewer"
import { getOwnedReport, getReportTaxonomy } from "@/lib/reports/repository"
import { toCampusInput } from "@/lib/reports/validation"

export default async function Page({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  const { id } = await params
  const path = "/workspace/reports/" + encodeURIComponent(id)
  const viewer = await requireViewer(path + "/edit", "Reporter")
  const report = await getOwnedReport(viewer.id, id)
  if (!report) notFound()
  if (report.locked || report.status !== "Open") {
    return (
      <Feedback
        tone="error"
        title="This report is locked"
        detail="Only open reports without an approved claim can be edited."
        href={path}
        linkLabel="View report"
      />
    )
  }
  const [{ categories }, zones] = await Promise.all([getReportTaxonomy(), getCampusZones()])
  return (
    <ReportFormScreen
      key={id + ":" + report.revision}
      id={id}
      report={report}
      categories={categories}
      zones={zones}
      mapZones={zones}
      photoAutofill
      latestEventAt={toCampusInput(new Date())}
    />
  )
}
