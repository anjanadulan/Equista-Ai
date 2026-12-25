import { notFound, redirect } from "next/navigation"

import { FoundReportFinish } from "@/components/workspace/report-form-finish"
import { requireViewer } from "@/lib/auth/viewer"
import { titled } from "@/lib/i18n/server"
import { ideasFor } from "@/lib/ownership/ideas"
import { getHiddenDetails } from "@/lib/ownership/repository"
import { getOwnedReport } from "@/lib/reports/repository"

export const generateMetadata = titled("reports.reportAnItem")

/** The optional last step of a found report, after it has been saved. */
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const viewer = await requireViewer("/workspace/reports/new/" + encodeURIComponent(id), "Reporter")
  const report = await getOwnedReport(viewer.id, id)
  if (!report) notFound()
  const view =
    report.kind === "Found" && report.status === "Open"
      ? await getHiddenDetails(viewer.id, id).catch(() => null)
      : null
  // The report itself is saved. Without a working key or an open report there is no last step.
  if (!view?.editable) redirect("/workspace/reports/" + id + "?saved=1")
  return (
    <FoundReportFinish
      held={report.held}
      ideas={ideasFor(report.title, report.categoryName)}
      view={{
        ...view,
        unavailable: view.unavailable || !process.env.CLAIM_EVIDENCE_KEYS?.trim(),
      }}
    />
  )
}
