import { randomUUID } from "node:crypto"
import Link from "next/link"
import { notFound } from "next/navigation"
import { HandoverForm } from "@/components/workspace/claim-forms"
import { Feedback, PageHeading, Status } from "@/components/workspace/ui"
import { requireViewer } from "@/lib/auth/viewer"
import { getHandoverTarget } from "@/lib/claims/repository"
import { toCampusInput } from "@/lib/reports/validation"

export default async function Page({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  const { id } = await params
  const back = "/workspace/review/" + encodeURIComponent(id)
  const viewer = await requireViewer(back + "/handover", "Custodian")
  const claim = await getHandoverTarget(viewer.id, id)
  if (!claim) notFound()
  if (
    claim.status !== "Approved" ||
    claim.foundHidden ||
    claim.foundStatus !== "Open"
  )
    return (
      <Feedback
        tone="error"
        title="Handover unavailable"
        detail="Handover requires an approved claim and an open, visible found report."
        href={back}
        linkLabel="View claim"
      />
    )
  return (
    <>
      <Link className="demo-back" href={back}>
        Back to claim
      </Link>
      <PageHeading
        title="Record handover"
        detail={claim.title + " · " + claim.claimantName}
        action={<Status>Approved</Status>}
      />
      <HandoverForm
        id={id}
        attempt={randomUUID()}
        initialAt={toCampusInput(new Date())}
      />
    </>
  )
}
