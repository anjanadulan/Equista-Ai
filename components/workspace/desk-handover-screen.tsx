import { randomUUID } from "node:crypto"
import Link from "next/link"
import { notFound } from "next/navigation"
import { getHandoverTarget } from "@/lib/claims/repository"
import { toCampusInput } from "@/lib/reports/validation"
import { HandoverForm, RegenerateHandoverCodeForm } from "./claim-forms"
import { Feedback, PageHeading, Status } from "./ui"

export async function DeskHandoverScreen({
  actor, id, initialPin,
}: {
  actor: string
  id: string
  initialPin?: string
}) {
  const claim = await getHandoverTarget(actor, id)
  if (!claim) notFound()
  const back = "/workspace/review/" + claim.id
  if (claim.status !== "Approved" || claim.foundHidden || claim.foundStatus !== "Open")
    return (
      <Feedback tone="error" title="Handover unavailable"
        detail="Handover requires an approved claim and an open, visible found report."
        href={back} linkLabel="View claim" />
    )

  return (
    <>
      <Link className="eq-back" href={back}>Back to claim</Link>
      <PageHeading title="Record handover" detail={claim.title + " · " + claim.claimantName}
        action={<Status>Approved</Status>} />
      <HandoverForm id={id} attempt={randomUUID()} initialAt={toCampusInput(new Date())} initialPin={initialPin} />
      {initialPin === undefined && <RegenerateHandoverCodeForm id={id} />}
    </>
  )
}
