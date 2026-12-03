import Link from "next/link"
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
import { reportMatchHref, strongestMatchFactors } from "@/lib/matching/model"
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
      <Link href={"/workspace/reports/" + id} className="demo-back">
        My report
      </Link>
      <PageHeading
        title="Possible match"
        action={
          canClaim && (
            <ActionLink href={claimHref(source)}>Start claim</ActionLink>
          )
        }
      />
      <ItemDetails listing={match.listing} />
      <Panel className="demo-detail-panel">
        <div className="demo-section-title">
          <h2>Ranking factors</h2>
          <Status>{Math.round(match.score * 100) + " / 100"}</Status>
        </div>
        <dl className="demo-facts">
          {strongestMatchFactors(match.factors).map(
            ({ factor, label, contribution }) => (
              <div key={factor}>
                <dt>{label}</dt>
                <dd>{(contribution * 100).toFixed(1)} points</dd>
              </div>
            )
          )}
        </dl>
      </Panel>
    </>
  )
}
