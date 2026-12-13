import { displayValue } from "@/lib/i18n/labels"
import { getTranslator } from "@/lib/i18n/server"
import Link from "next/link"
import { MatchFeedback, MatchScore } from "@/components/workspace/report-matches"
import styles from "@/components/workspace/reporter-browsing.module.css"
import { notFound } from "next/navigation"
import {
  ActionLink,
  ItemDetails,
  PageHeading,
  Panel,
} from "@/components/workspace/ui"
import { requireViewer } from "@/lib/auth/viewer"
import { claimHref } from "@/lib/claims/model"
import { canStartClaim } from "@/lib/claims/repository"
import {
  reportMatchHref,
  strongestMatchFactors,
} from "@/lib/matching/model"
import { getReportSuggestion, matchPhoto } from "@/lib/matching/repository"

export default async function Page({
  params,
}: {
  params: Promise<{ id: string; candidateId: string }>
}) {
  const translator = await getTranslator()
  const { t } = translator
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
        {t("matches.myReport")}
      </Link>
      <PageHeading
        title={t("matches.matchDetails")}
        action={
          canClaim && (
            <ActionLink href={claimHref(source)}>{t("matches.startClaim")}</ActionLink>
          )
        }
      />
      <div className={styles.matchOverview}>
        <div className={styles.detailHero}>
          <ItemDetails listing={match.listing} photo={matchPhoto(match)} />
        </div>
        <Panel className={`eq-detail-panel ${styles.surface}`}>
          <h2>{t("matches.rankingFactors")}</h2>
          <MatchScore score={match.score} />
          <ul className={styles.factorList}>
            {strongestMatchFactors(match.factors).map(({ factor, label }) => (
              <li key={factor}>{displayValue(translator, label)}</li>
            ))}
          </ul>
          <MatchFeedback reportId={id} match={match} />
        </Panel>
      </div>
    </>
  )
}
