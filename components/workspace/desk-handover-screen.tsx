import { getTranslator } from "@/lib/i18n/server"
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
  const { t } = await getTranslator()
  const claim = await getHandoverTarget(actor, id)
  if (!claim) notFound()
  const back = "/workspace/review/" + claim.id
  if (claim.status !== "Approved" || claim.foundHidden || claim.foundStatus !== "Open")
    return (
      <Feedback tone="error" title={t("desk.handoverUnavailable")}
        detail={t("desk.handoverRequiresAnApprovedClaimAndAn")}
        href={back} linkLabel={t("desk.viewClaim")} />
    )

  return (
    <>
      <Link className="eq-back" href={back}>{t("desk.backToClaim")}</Link>
      <PageHeading title={t("desk.recordHandover")} detail={claim.title + " · " + claim.claimantName}
        action={<Status>{t("desk.approved")}</Status>} />
      <HandoverForm id={id} attempt={randomUUID()} initialAt={toCampusInput(new Date())} initialPin={initialPin} />
      {initialPin === undefined && <RegenerateHandoverCodeForm id={id} />}
    </>
  )
}
