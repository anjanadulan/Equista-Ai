import { getTranslator } from "@/lib/i18n/server"
import { randomUUID } from "node:crypto"
import Link from "next/link"
import { NewClaimForm } from "@/components/workspace/claim-forms"
import { FormPageLayout } from "@/components/workspace/form-page-layout"
import { Feedback, ItemDetails, PageHeading } from "@/components/workspace/ui"
import { requireViewer } from "@/lib/auth/viewer"
import { getClaimEntry } from "@/lib/claims/repository"

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{
    item?: string | string[]
    report?: string | string[]
    candidate?: string | string[]
  }>
}) {
  const { t } = await getTranslator()
  const { item, report, candidate } = await searchParams
  const query = new URLSearchParams()
  if (typeof item === "string") query.set("item", item)
  if (typeof report === "string") query.set("report", report)
  if (typeof candidate === "string") query.set("candidate", candidate)
  const viewer = await requireViewer(
    "/workspace/claims/new" + (query.size ? "?" + query : ""),
    "Reporter"
  )
  const source = {
    foundId: typeof item === "string" ? item : "",
    sourceId: typeof report === "string" ? report : null,
    candidateId: typeof candidate === "string" ? candidate : null,
  }
  const malformed =
    Array.isArray(report) ||
    Array.isArray(candidate) ||
    Boolean(source.sourceId) !== Boolean(source.candidateId)
  const entry = malformed ? null : await getClaimEntry(viewer.id, source)
  if (!entry)
    return (
      <Feedback
        tone="error"
        title={t("claims.itemUnavailableForClaims")}
        detail={t("claims.openAnEligibleFoundItemOrA")}
        href="/workspace/search?kind=Found"
        linkLabel={t("claims.exploreFoundItems")}
      />
    )
  return (
    <FormPageLayout>
      <Link href="/workspace/claims" className="eq-back">
        {t("claims.myClaims")}
      </Link>
      <PageHeading
        title={t("claims.startAnOwnershipClaim")}
        detail={t("claims.giveTheCustodianADetailOnlyThe")}
      />
      <ItemDetails listing={entry.found} />
      <NewClaimForm
        key={source.foundId + (source.candidateId ?? "")}
        id={randomUUID()}
        source={source}
        lostReports={entry.lostReports}
      />
    </FormPageLayout>
  )
}
