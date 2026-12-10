import { getTranslator } from "@/lib/i18n/server"
import { notFound } from "next/navigation"
import { PrivateThanks } from "@/components/workspace/private-community"
import { getThanksState } from "@/lib/community/repository"
import { ClaimScreen } from "@/components/workspace/claims"
import { DeskHandoverCode } from "@/components/workspace/desk-handover-code"
import { requireViewer } from "@/lib/auth/viewer"
import { getClaimDetail } from "@/lib/claims/repository"
import { getClaimantHandoverCode } from "@/lib/desk/codes"

export default async function Page({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>
  searchParams: Promise<{
    submitted?: string | string[]
    thanks?: string | string[]
  }>
}) {
  const { t } = await getTranslator()
  const [{ id }, { submitted, thanks }] = await Promise.all([
    params,
    searchParams,
  ])
  const viewer = await requireViewer(
    "/workspace/claims/" +
      encodeURIComponent(id) +
      (submitted === "1" ? "?submitted=1" : ""),
    "Reporter"
  )
  const claim = await getClaimDetail(viewer.id, id, "Reporter")
  if (!claim) notFound()
  const thankYou =
    claim.status === "Handed over" ? await getThanksState(viewer.id, id) : null
  const code = claim.status === "Approved" ? await getClaimantHandoverCode(viewer.id, id) : null
  return (
    <>
      <ClaimScreen
        claim={claim}
        submitted={submitted === "1"}
        handover={claim.status === "Approved" ? <DeskHandoverCode code={code} /> : undefined}
      />
      {thanks === "unavailable" && (
        <p className="eq-form-error" role="alert">
          {t("claims.thatThankYouIsUnavailable")}
        </p>
      )}
      {thankYou && <PrivateThanks claim={id} preset={thankYou.preset} />}
    </>
  )
}
