import { displayValue } from "@/lib/i18n/labels"
import type { MessageKey, Translator } from "@/lib/i18n/messages"
import { getTranslator } from "@/lib/i18n/server"
import Link from "next/link"
import {
  CheckIcon,
  CaretDownIcon,
  MagnifyingGlassIcon,
  SealCheckIcon,
  XIcon,
} from "@phosphor-icons/react/dist/ssr"
import {
  matchConfidence,
  matchConflicts,
  reportMatchHref,
  strongestMatchFactors,
  type MatchFactors,
  type MatchingState,
} from "@/lib/matching/model"
import { matchPhoto, type MatchSuggestion } from "@/lib/matching/repository"
import { localizePhotoOnly } from "@/lib/reports/photo-first"
import type { ItemKind } from "@/lib/workspace/model"
import { ListingFacts } from "./browse-card"
import { MatchVerdict, RestoreMatch } from "./match-feedback"
import { MatchingLive } from "./matching-live"
import { ActionLink, EmptyState, ItemArt, SectionHeader } from "./ui"
import live from "./matching-live.module.css"
import styles from "./match-card.module.css"

/** In words only. The score orders suggestions; it is not a chance, so it is never shown. */
export function MatchBand({ score, translator: { t } }: { score: number; translator: Translator }) {
  const strong = matchConfidence(score) === "Strong match"
  const Icon = strong ? SealCheckIcon : MagnifyingGlassIcon
  return (
    <span className={styles.band} data-strong={strong || undefined}>
      <Icon size={17} weight={strong ? "fill" : "bold"} aria-hidden />
      {t(strong ? "labels.strongMatch" : "matches.worthALook")}
    </span>
  )
}

/** The model names some signals in technical words. These say the same to a student. */
const plainReasons: Partial<Record<string, MessageKey>> = {
  "Photo similarity": "matches.fitPhotos",
  "Photo matches description": "matches.fitPhotoText",
  "Description similarity": "matches.fitText",
  "Similar wording": "matches.fitWords",
}

export function MatchReasons({ factors, translator, limit }: {
  factors: MatchFactors
  translator: Translator
  limit?: number
}) {
  const { t } = translator
  const groups = [
    { title: t("matches.why"), reasons: strongestMatchFactors(factors).slice(0, limit), fits: true },
    { title: t("matches.notFit"), reasons: matchConflicts(factors), fits: false },
  ]
  return groups.map(({ title, reasons, fits }) =>
    reasons.length > 0 && (
      <div key={title} className={styles.reasonGroup} data-fits={fits}>
        <h4>{title}</h4>
        <ul>
          {reasons.map(({ factor, label }) => (
            <li key={factor}>
              <span aria-hidden>{fits ? <CheckIcon size={13} weight="bold" /> : <XIcon size={13} weight="bold" />}</span>
              {plainReasons[label] ? t(plainReasons[label]) : displayValue(translator, label)}
            </li>
          ))}
        </ul>
      </div>
    )
  )
}

function MatchSkeletons() {
  return (
    <ol className={styles.list} aria-hidden="true">
      {[0, 1].map((index) => (
        <li key={index} className={styles.card}>
          <span className={live.skeletonThumb} />
          <div className={live.skeletonText}>
            <span className={live.skeletonLine} data-short />
            <span className={live.skeletonLine} data-wide />
            <span className={live.skeletonLine} data-short />
          </div>
        </li>
      ))}
    </ol>
  )
}

export async function ReportMatches({
  reportId,
  kind,
  matches,
  state,
  revision,
  dismissed,
}: {
  reportId: string
  kind: ItemKind
  matches: MatchSuggestion[]
  state: MatchingState | null
  revision: number
  dismissed: { id: string; title: string }[]
}) {
  const translator = await getTranslator()
  const { t } = translator
  const lost = kind === "Lost"
  const pending = state === "queued" || state === "processing"
  return (
    <section className={styles.section} aria-labelledby="report-matches">
      <SectionHeader
        id="report-matches"
        title={matches.length ? t("dash.matchCount", { count: matches.length }) : t("matches.possibleMatches")}
        detail={matches.length ? t(lost ? "matches.listHintLost" : "matches.listHintFound") : undefined}
      />
      <MatchingLive
        key={revision}
        reportId={reportId}
        initialState={state}
        initialSuggestions={matches.length}
        revision={revision}
      />
      {matches.length ? (
        <ol className={styles.list}>
          {matches.map((match, index) => {
            const listing = localizePhotoOnly(match.listing, t)
            const href = reportMatchHref(reportId, match.id)
            const photo = matchPhoto(match)
            return (
              <li key={match.id} className={styles.card}>
                <div className={styles.thumb}>
                  <ItemArt listing={match.listing} photo={photo} />
                </div>
                <div className={styles.body}>
                  <MatchBand score={match.score} translator={translator} />
                  <h3><Link href={href} prefetch={false}>{listing.title}</Link></h3>
                  <ListingFacts listing={listing} translator={translator} />
                  <div className={styles.reasonsRow}>
                    <MatchReasons factors={match.factors} translator={translator} limit={3} />
                  </div>
                  <MatchVerdict
                    reportId={reportId}
                    candidateId={match.id}
                    lost={lost}
                    confirmed={match.confirmed}
                    compareHref={href}
                    first={index === 0}
                  />
                </div>
              </li>
            )
          })}
        </ol>
      ) : pending ? (
        <MatchSkeletons />
      ) : state !== "failed" && (
        <EmptyState
          compact
          title={t("matches.none")}
          detail={t("matches.noneDetail")}
          action={<ActionLink href={"/workspace/search?kind=" + (lost ? "Found" : "Lost")} variant="secondary">{t("search.exploreItems")}</ActionLink>}
        />
      )}
      {dismissed.length > 0 && (
        <details className={styles.dismissed}>
          <summary>
            <CaretDownIcon size={18} aria-hidden />
            {t("matches.removedCount", { count: dismissed.length })}
          </summary>
          <ul>
            {dismissed.map((entry) => (
              <li key={entry.id}>
                <span>{entry.title}</span>
                <RestoreMatch reportId={reportId} candidateId={entry.id} lost={lost} />
              </li>
            ))}
          </ul>
        </details>
      )}
    </section>
  )
}
