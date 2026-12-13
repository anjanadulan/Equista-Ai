import { displayValue } from "@/lib/i18n/labels"
import { getTranslator } from "@/lib/i18n/server"
import Link from "next/link"
import {
  ArrowRightIcon,
  CalendarBlankIcon,
  MapPinIcon,
  TagIcon,
} from "@phosphor-icons/react/dist/ssr"
import {
  matchConfidence,
  reportMatchHref,
  strongestMatchFactors,
  type MatchingState,
} from "@/lib/matching/model"
import { matchPhoto, type MatchSuggestion } from "@/lib/matching/repository"
import { MatchFeedbackForm } from "./match-feedback"
import { MatchingLive } from "./matching-live"
import { Feedback, ItemArt, Tag } from "./ui"
import styles from "./reporter-browsing.module.css"
import live from "./matching-live.module.css"
import card from "./match-card.module.css"
import { localizePhotoOnly } from "@/lib/reports/photo-first"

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

function MatchSkeletons() {
  return (
    <ol className={card.list} aria-hidden="true">
      {[0, 1, 2].map((index) => (
        <li key={index} className={card.card}>
          <div className={live.skeletonCard}>
            <span className={live.skeletonThumb} />
            <div className={live.skeletonText}>
              <span className={live.skeletonLine} data-wide />
              <span className={live.skeletonLine} data-short />
            </div>
          </div>
        </li>
      ))}
    </ol>
  )
}

export async function ReportMatches({
  reportId,
  matches,
  state,
  revision,
  dismissed,
}: {
  reportId: string
  matches: MatchSuggestion[]
  state: MatchingState | null
  revision: number
  dismissed: { id: string; title: string }[]
}) {
  const translator = await getTranslator()
  const { t } = translator
  const pending = state === "queued" || state === "processing"
  return (
    <section aria-labelledby="report-matches">
      <MatchingLive
        key={revision}
        reportId={reportId}
        initialState={state}
        initialSuggestions={matches.length}
        revision={revision}
      />
      <div className="eq-section-title">
        <h2 id="report-matches">
          {matches.length
            ? t("matches.possibleMatchesCount", { count: matches.length })
            : t("matches.possibleMatches")}
        </h2>
      </div>
      {matches.length ? (
        <ol className={card.list}>
          {matches.map((match, index) => {
            const listing = localizePhotoOnly(match.listing, t)
            const top =
              index === 0 && matchConfidence(match.score) === "Strong match"
            const factors = strongestMatchFactors(match.factors).slice(0, 3)
            return (
              <li key={match.id} className={card.card} data-top={top || undefined}>
                <Link
                  className={card.main}
                  href={reportMatchHref(reportId, match.id)}
                  prefetch={false}
                >
                  <div className={card.thumb}>
                    <ItemArt listing={listing} photo={matchPhoto(match)} />
                  </div>
                  <div className={card.body}>
                    <div className={card.tags}>
                      <Tag tone={listing.kind === "Lost" ? "pink" : "mint"}>
                        {displayValue(translator, listing.kind)}
                      </Tag>
                      {top && <Tag tone="orange">{t("matches.topMatch")}</Tag>}
                    </div>
                    <h3 className={card.title}>
                      {listing.title}
                      <ArrowRightIcon aria-hidden size={16} />
                    </h3>
                    <p className={card.meta}>
                      <span><MapPinIcon aria-hidden size={14} /> {listing.zoneName}</span>
                      <span><TagIcon aria-hidden size={14} /> {listing.categoryName}</span>
                      <span><CalendarBlankIcon aria-hidden size={14} /> {translator.date(listing.eventDate, { dateStyle: "medium" })}</span>
                    </p>
                    {listing.summary && <p className={card.summary}>{listing.summary}</p>}
                  </div>
                </Link>
                <div className={card.side}>
                  <MatchScore score={match.score} />
                  {!!factors.length && (
                    <ul className={card.factors}>
                      {factors.map(({ label }) => (
                        <li key={label}>{displayValue(translator, label)}</li>
                      ))}
                    </ul>
                  )}
                  <MatchFeedback reportId={reportId} match={match} />
                </div>
              </li>
            )
          })}
        </ol>
      ) : pending ? (
        <MatchSkeletons />
      ) : (
        <Feedback
          title={t("matches.noSuggestionsYet")}
          href="/workspace/search"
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
