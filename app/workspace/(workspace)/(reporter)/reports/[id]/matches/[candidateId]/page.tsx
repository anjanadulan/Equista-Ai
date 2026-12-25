import type { Metadata } from "next"
import Link from "next/link"
import { notFound } from "next/navigation"
import { ArrowLeftIcon, LockSimpleIcon, WarningIcon } from "@phosphor-icons/react/dist/ssr"

import styles from "@/components/workspace/match-card.module.css"
import { MatchVerdict } from "@/components/workspace/match-feedback"
import { readOwnClaim } from "@/components/workspace/own-claim"
import { MatchBand, MatchReasons } from "@/components/workspace/report-matches"
import { reportPhotoSrc } from "@/components/workspace/report-photo-src"
import {
  ActionLink,
  BlurredPhoto,
  Callout,
  ItemArt,
  MoreLink,
} from "@/components/workspace/ui"
import { requireViewer } from "@/lib/auth/viewer"
import { claimHref } from "@/lib/claims/model"
import { canStartClaim } from "@/lib/claims/repository"
import { getTranslator } from "@/lib/i18n/server"
import { matchConfidence, reportMatchHref } from "@/lib/matching/model"
import { getReportSuggestion, matchPhoto } from "@/lib/matching/repository"
import { localizePhotoOnly } from "@/lib/reports/photo-first"
import { getOwnedReport } from "@/lib/reports/repository"

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getTranslator()
  return { title: t("matches.compareTitle") }
}

export default async function Page({
  params,
}: {
  params: Promise<{ id: string; candidateId: string }>
}) {
  const translator = await getTranslator()
  const { t, date } = translator
  const { id, candidateId } = await params
  const viewer = await requireViewer(
    reportMatchHref(encodeURIComponent(id), encodeURIComponent(candidateId)),
    "Reporter"
  )
  const [match, report] = await Promise.all([
    getReportSuggestion(viewer.id, id, candidateId),
    getOwnedReport(viewer.id, id),
  ])
  if (!match || !report) notFound()

  const lost = report.kind === "Lost"
  const source = { foundId: match.listing.id, sourceId: id, candidateId }
  const [canClaim, claimId] = await Promise.all([
    lost && canStartClaim(viewer.id, source),
    readOwnClaim(viewer.id, match.listing.id),
  ])
  const strong = matchConfidence(match.score) === "Strong match"
  const mine = localizePhotoOnly(report, t)
  const theirs = localizePhotoOnly(match.listing, t)
  const photo = matchPhoto(match)
  const day = { dateStyle: "medium" } as const
  const rows = [
    { name: t("search.category"), mine: mine.categoryName, theirs: theirs.categoryName },
    { name: t("matches.where"), mine: mine.zoneName, theirs: theirs.zoneName },
    {
      name: t("matches.when"),
      mine: date(report.eventAt, day),
      theirs: date(match.listing.eventDate, { ...day, timeZone: "UTC" }),
      differs: match.factors.time?.conflict,
    },
  ]

  return (
    <div className={styles.page}>
      <Link href={"/workspace/reports/" + id} className="eq-back">
        <ArrowLeftIcon size={16} aria-hidden /> {t("matches.backToReport")}
      </Link>
      <header className={styles.intro} data-strong={strong || undefined}>
        <h1>{t(lost ? "matches.titleLost" : "matches.titleFound")}</h1>
        <MatchBand score={match.score} translator={translator} />
        <p>{t(strong ? "matches.strongHint" : "matches.possibleHint")}</p>
      </header>

      <div className={styles.columns}>
        <table className={styles.compare}>
          <caption className="eq-sr-only">{t("matches.compareTitle")}</caption>
          <thead>
            <tr>
              <th scope="col"><span className="eq-sr-only">{t("matches.row")}</span></th>
              <th scope="col"><span>{t("matches.yourReport")}</span></th>
              <th scope="col"><span>{t(lost ? "matches.theirFound" : "matches.theirLost")}</span></th>
            </tr>
          </thead>
          <tbody>
            <tr className={styles.photoRow}>
              <th scope="row">{t("matches.photo")}</th>
              <td>
                <ItemArt
                  listing={report}
                  photo={report.hasPhoto ? { reportId: id, revision: report.revision } : null}
                  comparing
                />
              </td>
              <td>
                {photo?.variant === "preview" ? (
                  <BlurredPhoto src={reportPhotoSrc(photo)} alt={t("matches.blurredPhotoAlt")} />
                ) : (
                  <ItemArt listing={match.listing} photo={photo} comparing />
                )}
              </td>
            </tr>
            <tr>
              <th scope="row">{t("matches.item")}</th>
              {[{ listing: mine, kind: report.kind }, { listing: theirs, kind: match.listing.kind }].map(({ listing, kind }) => (
                <td key={kind}>
                  <strong>{listing.title}</strong>
                  <p>{listing.summary}</p>
                </td>
              ))}
            </tr>
            {rows.map((row) => (
              <tr key={row.name}>
                <th scope="row">{row.name}</th>
                <td>{row.mine}</td>
                <td>
                  {row.theirs}
                  {row.differs && (
                    <div>
                      <span className={styles.differs}>
                        <WarningIcon size={14} weight="fill" aria-hidden /> {t("labels.foundBeforeLost")}
                      </span>
                    </div>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>

        <section className={styles.decide} aria-label={t("matches.decide")}>
          <MatchReasons factors={match.factors} translator={translator} limit={5} />
          <div className={styles.act}>
            {claimId ? (
              <Callout
                title={t("search.alreadyClaimed")}
                action={<ActionLink href={"/workspace/claims/" + claimId}>{t("search.openMyClaim")}</ActionLink>}
              >
                {t("search.alreadyClaimedDetail")}
              </Callout>
            ) : lost && !canClaim && (
              <Callout
                tone="warning"
                title={t("search.notClaimable")}
                action={<MoreLink href="/workspace/claims">{t("claims.myClaims")}</MoreLink>}
              >
                {t("matches.notClaimableDetail")}
              </Callout>
            )}
            {!claimId && (
              <MatchVerdict
                reportId={id}
                candidateId={candidateId}
                lost={lost}
                confirmed={match.confirmed}
                claimHref={canClaim ? claimHref(source) : undefined}
                note={lost ? (canClaim ? t("matches.claimNote") : undefined) : t("matches.sameNote")}
              />
            )}
          </div>
          {photo?.variant === "preview" && (
            <Callout title={t("matches.blurredTitle")} icon={<LockSimpleIcon size={20} weight="fill" />}>
              {t(lost ? "matches.blurredWhy" : "matches.blurredWhyFinder")}
            </Callout>
          )}
        </section>
      </div>
    </div>
  )
}
