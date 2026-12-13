import { notFound } from "next/navigation"

import { ReportMatches } from "@/components/workspace/report-matches"
import { ReportScreen } from "@/components/workspace/report-detail"
import { requireViewer } from "@/lib/auth/viewer"
import {
  listDismissedMatches,
  listReportSuggestions,
} from "@/lib/matching/repository"
import { getOwnedReport } from "@/lib/reports/repository"

export default async function Page({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>
  searchParams: Promise<{ saved?: string | string[] }>
}) {
  const [{ id }, { saved }] = await Promise.all([params, searchParams])
  const path = "/workspace/reports/" + encodeURIComponent(id)
  const viewer = await requireViewer(path, "Reporter")
  const [report, matches, dismissed] = await Promise.all([
    getOwnedReport(viewer.id, id),
    listReportSuggestions(viewer.id, id),
    listDismissedMatches(viewer.id, id),
  ])
  if (!report) notFound()

  return (
    <>
        <ReportScreen
          key={id}
          report={report}
          notice={
            saved === "1"
              ? "saved"
              : saved === "existing"
                ? "existing"
                : undefined
          }
        />
      {report.status === "Open" && !report.hidden && (
        <ReportMatches
          reportId={report.id}
          matches={matches.filter(
            (match) => match.reportRevision === report.revision
          )}
          state={report.matchingState}
          revision={report.revision}
          dismissed={dismissed}
        />
      )}
    </>
  )
}
