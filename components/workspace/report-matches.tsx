import { displayValue } from "@/lib/i18n/labels"
import { getTranslator } from "@/lib/i18n/server"
import Link from "next/link"
import { ArrowRightIcon, MapPinIcon } from "@phosphor-icons/react/dist/ssr"
import {
  matchConfidence,
  reportMatchHref,
  strongestMatchFactors,
} from "@/lib/matching/model"
import { listDismissedMatches, type MatchSuggestion } from "@/lib/matching/repository"
import { MatchFeedbackForm } from "./match-feedback"
import { requireViewer } from "@/lib/auth/viewer"
import { Feedback, ItemArt, Tag } from "./ui"
import styles from "./reporter-browsing.module.css"

export async function MatchScore({ score }: { score: number }) {
  const translator = await getTranslator()
  const band = matchConfidence(score)
  const confidence = displayValue(translator, band)
  const value = Math.round(Math.min(1, Math.max(0, score)) * 100)
  return (
    <div className={styles.score}>
      <div className={styles.scoreLabel}>
        <Tag tone={band === "Strong match" ? "mint" : "lavender"}>
          {confidence}
        </Tag>
        <strong>{translator.number(value / 100, { style: "percent" })}</strong>
      </div>
      <progress aria-label={confidence} value={value} max={100} />
    </div>
  )
}

export function MatchFeedback({ reportId, match }: { reportId: string; match: MatchSuggestion }) {
  return <MatchFeedbackForm reportId={reportId} candidateId={match.id} confirmed={match.confirmed} />
}

export async function ReportMatches({
  reportId,
  matches,
  pending,
}: {
  reportId: string
  matches: MatchSuggestion[]
  pending: boolean
}) {
  const translator = await getTranslator()
  const { t } = translator
  const viewer = await requireViewer("/workspace/reports/" + reportId, "Reporter")
  const dismissed = await listDismissedMatches(viewer.id, reportId)
  return (
    <section aria-labelledby="report-matches">
      <div className="eq-section-title">
        <h2 id="report-matches">{t("matches.possibleMatches")}</h2>
      </div>
      {matches.length ? (
        <ol className={styles.matchList}>
          {matches.map((match) => (
            <li key={match.id} className={styles.matchCard}>
              <Link
                className={styles.matchLink}
                href={reportMatchHref(reportId, match.id)}
                prefetch={false}
              >
                <div className={styles.rowThumbnail}><ItemArt listing={match.listing} /></div>
                <div className="eq-row-text">
                  <strong>{match.listing.title}</strong>
                  <p className={styles.metaLine}><MapPinIcon aria-hidden size={15} /> {match.listing.zoneName}</p>
                  <small className={styles.matchFactors}>
                    {strongestMatchFactors(match.factors)
                      .slice(0, 2)
                      .map(({ label }) => displayValue(translator, label))
                      .join(" · ")}
                  </small>
                </div>
                <ArrowRightIcon aria-hidden size={18} />
              </Link>
              <MatchScore score={match.score} />
              <MatchFeedback reportId={reportId} match={match} />
            </li>
          ))}
        </ol>
      ) : (
        <Feedback
          title={t("matches.noSuggestionsYet")}
          detail={pending ? t("matches.matchingIsInProgressRefreshAfterProcessing") : undefined}
          href={pending ? undefined : "/workspace/search"}
          linkLabel={t("search.exploreItems")}
        />
      )}
      {!!dismissed.length && (
        <details className={styles.dismissed}>
          <summary>{t("matches.dismissedMatches")}</summary>
          <ul className="eq-list">
            {dismissed.map(({ id, title }) => (
              <li className={styles.dismissedRow} key={id}>
                <span>{title}</span>
                <MatchFeedbackForm reportId={reportId} candidateId={id} dismissed />
              </li>
            ))}
          </ul>
        </details>
      )}
    </section>
  )
}
