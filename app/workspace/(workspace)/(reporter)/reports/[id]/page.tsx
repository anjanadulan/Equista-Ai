import type { Metadata } from "next"
import { notFound } from "next/navigation"

import { HiddenDetailsEditor } from "@/components/workspace/hidden-details"
import { ReportMatches } from "@/components/workspace/report-matches"
import { readReportClaim } from "@/components/workspace/own-claim"
import { ReportScreen } from "@/components/workspace/report-detail"
import { ActionLink, Callout } from "@/components/workspace/ui"
import { requireViewer } from "@/lib/auth/viewer"
import { getTranslator } from "@/lib/i18n/server"
import {
  listDismissedMatches,
  listReportSuggestions,
} from "@/lib/matching/repository"
import { ideasFor } from "@/lib/ownership/ideas"
import { getHiddenDetails } from "@/lib/ownership/repository"
import { getOwnedReport } from "@/lib/reports/repository"

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getTranslator()
  return { title: t("matches.myReport") }
}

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
  const { t } = await getTranslator()
  const [report, suggestions, dismissed] = await Promise.all([
    getOwnedReport(viewer.id, id),
    listReportSuggestions(viewer.id, id),
    listDismissedMatches(viewer.id, id),
  ])
  if (!report) notFound()

  const open = report.status === "Open" && !report.hidden
  const matches = open && !report.locked
    ? suggestions.filter((match) => match.reportRevision === report.revision)
    : []
  const claimId = open && report.kind === "Lost" && report.claimPending
    ? await readReportClaim(viewer.id, id)
    : null
  const hidden = report.kind === "Found" && report.status === "Open"
    ? await getHiddenDetails(viewer.id, id)
    : null

  return (
    <ReportScreen
      key={id}
      report={report}
      matchCount={matches.length}
      notice={saved === "1" ? "saved" : saved === "existing" ? "existing" : undefined}
      matches={claimId ? (
        <Callout
          title={t("search.alreadyClaimed")}
          action={<ActionLink href={"/workspace/claims/" + claimId}>{t("search.openMyClaim")}</ActionLink>}
        >
          {t("search.alreadyClaimedDetail")}
        </Callout>
      ) : open && !report.locked && (
        <ReportMatches
          reportId={report.id}
          kind={report.kind}
          matches={matches}
          state={report.matchingState}
          revision={report.revision}
          dismissed={dismissed}
        />
      )}
      hiddenDetails={hidden && (
        <HiddenDetailsEditor
          reportId={report.id}
          view={hidden}
          ideas={ideasFor(report.title, report.categoryName)}
        />
      )}
    />
  )
}
