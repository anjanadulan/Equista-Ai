import Link from "next/link"
import { MatchFeedback } from "@/components/workspace/report-matches"
import { notFound } from "next/navigation"
import {
  ActionLink,
  ItemDetails,
  PageHeading,
  Panel,
  Status,
} from "@/components/workspace/ui"
import { requireViewer } from "@/lib/auth/viewer"
import { claimHref } from "@/lib/claims/model"
import { canStartClaim } from "@/lib/claims/repository"
import {
  matchConfidence,
  reportMatchHref,
  strongestMatchFactors,
} from "@/lib/matching/model"
import { getReportSuggestion } from "@/lib/matching/repository"

export default async function Page({
  params,
}: {
  params: Promise<{ id: string; candidateId: string }>
}) {
  const { id, candidateId } = await params
  const viewer = await requireViewer(
    reportMatchHref(encodeURIComponent(id), encodeURIComponent(candidateId)),
    "Reporter"
  )
  const match = await getReportSuggestion(viewer.id, id, candidateId)
  if (!match) notFound()

  const source = { foundId: match.listing.id, sourceId: id, candidateId }
  const canClaim =
    match.listing.kind === "Found" && (await canStartClaim(viewer.id, source))
  return (
    <>
      <Link href={"/workspace/reports/" + id} className="eq-back">
        My report
      </Link>
      <PageHeading
        title="Match details"
        action={
          canClaim && (
            <ActionLink href={claimHref(source)}>Start claim</ActionLink>
          )
        }
      />
      <ItemDetails listing={match.listing} />
      <MatchFeedback reportId={id} match={match} />
      <Panel className="eq-detail-panel">
        <div className="eq-section-title">
          <h2>Ranking factors</h2>
          <Status>{matchConfidence(match.score)}</Status>
        </div>
        <ul className="eq-facts">
          {strongestMatchFactors(match.factors).map(({ factor, label }) => (
            <li key={factor}>{label}</li>
          ))}
        </ul>
      </Panel>
    </>
  )
}
