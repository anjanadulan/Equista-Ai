import { notFound } from "next/navigation"
import { ListingScreen } from "@/components/workspace/report-listings"
import { DeskReceive } from "@/components/workspace/desk-receive"
import { readOwnClaim } from "@/components/workspace/own-claim"
import { requireViewer } from "@/lib/auth/viewer"
import { claimHref } from "@/lib/claims/model"
import { canStartClaim } from "@/lib/claims/repository"
import { getListing, ownsReport } from "@/lib/reports/repository"

export default async function Page({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  const { id } = await params
  const viewer = await requireViewer("/workspace/search/" + encodeURIComponent(id))
  const listing = await getListing(id)
  if (!listing) notFound()

  const source = { foundId: id, sourceId: null, candidateId: null }
  const [owned, canClaim, claimId] = await Promise.all([
    ownsReport(viewer.id, id),
    listing.kind === "Found" && canStartClaim(viewer.id, source),
    readOwnClaim(viewer.id, id),
  ])
  return (
    <>
      <ListingScreen
        listing={listing}
        owned={owned}
        claimId={claimId}
        startClaimHref={canClaim ? claimHref(source) : undefined}
      />
      {viewer.role === "Custodian" && <DeskReceive actor={viewer.id} id={id} />}
    </>
  )
}
