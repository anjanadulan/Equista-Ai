import { getTranslator, titled } from "@/lib/i18n/server"
import { notFound } from "next/navigation"

import { EditReportScreen } from "@/components/workspace/reports"
import { getCampusZones } from "@/components/workspace/campus-map-data"
import { Feedback } from "@/components/workspace/ui"
import { requireViewer } from "@/lib/auth/viewer"
import { getOwnedReport, getReportTaxonomy } from "@/lib/reports/repository"
import { toCampusInput } from "@/lib/reports/validation"

export const generateMetadata = titled("reports.editReport")

export default async function Page({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  const { t } = await getTranslator()
  const { id } = await params
  const path = "/workspace/reports/" + encodeURIComponent(id)
  const viewer = await requireViewer(path + "/edit", "Reporter")
  const report = await getOwnedReport(viewer.id, id)
  if (!report) notFound()
  if (report.locked || report.status !== "Open") {
    return (
      <Feedback
        tone="error"
        title={t("reports.thisReportIsLocked")}
        detail={t("reports.onlyOpenReportsWithoutAnApprovedClaim")}
        href={path}
        linkLabel={t("reports.viewReport")}
      />
    )
  }
  const [{ categories }, zones] = await Promise.all([
    getReportTaxonomy(),
    getCampusZones(),
  ])
  return (
    <EditReportScreen
      key={id + ":" + report.revision}
      report={report}
      categories={categories}
      zones={zones}
      now={toCampusInput(new Date())}
    />
  )
}
