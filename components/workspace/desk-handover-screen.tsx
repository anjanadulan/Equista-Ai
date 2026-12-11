import { getTranslator } from "@/lib/i18n/server"
import { randomUUID } from "node:crypto"
import Link from "next/link"
import { CheckCircleIcon, HandshakeIcon, KeyIcon } from "@phosphor-icons/react/dist/ssr"
import { notFound } from "next/navigation"
import { getHandoverTarget } from "@/lib/claims/repository"
import { toCampusInput } from "@/lib/reports/validation"
import { HandoverForm, RegenerateHandoverCodeForm } from "./claim-forms"
import { Feedback, PageHeading, PastelCard, Tag } from "./ui"
import "./operations.css"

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
      <PastelCard className="eq-operations-handover" tone="lavender">
        <PageHeading title={t("desk.recordHandover")} detail={claim.title + " · " + claim.claimantName}
          action={<Tag tone="mint">{t("desk.approved")}</Tag>} />
        <ol className="eq-operations-steps">
          <li><span><CheckCircleIcon size={22} weight="fill" aria-hidden /></span>{t("desk.approved")}</li>
          <li aria-current="step"><span><KeyIcon size={22} weight="bold" aria-hidden /></span>{t("desk.handoverCode")}</li>
          <li><span><HandshakeIcon size={22} weight="duotone" aria-hidden /></span>{t("claims.handoverOutcome")}</li>
        </ol>
      </PastelCard>
      <HandoverForm id={id} attempt={randomUUID()} initialAt={toCampusInput(new Date())} initialPin={initialPin} />
      {initialPin === undefined && <RegenerateHandoverCodeForm id={id} />}
    </>
  )
}
