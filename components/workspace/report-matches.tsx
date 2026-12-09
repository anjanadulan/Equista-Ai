import { displayValue } from "@/lib/i18n/labels"
import { getTranslator } from "@/lib/i18n/server"
import Link from "next/link"
import {
  matchConfidence,
  reportMatchHref,
  strongestMatchFactors,
} from "@/lib/matching/model"
import { listDismissedMatches, type MatchSuggestion } from "@/lib/matching/repository"
import { MatchFeedbackForm } from "./match-feedback"
import { requireViewer } from "@/lib/auth/viewer"
import { Panel, Status } from "./ui"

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
        <ol className="eq-list">
          {matches.map((match) => (
            <li key={match.id}>
              <Link
                className="eq-row eq-row-link"
                href={reportMatchHref(reportId, match.id)}
                prefetch={false}
              >
                <div className="eq-row-text">
                  <strong>{match.listing.title}</strong>
                  <p>{match.listing.zoneName}</p>
                  <small>
                    {strongestMatchFactors(match.factors)
                      .slice(0, 2)
                      .map(({ label }) => displayValue(translator, label))
                      .join(" · ")}
                  </small>
                </div>
                <Status>{matchConfidence(match.score)}</Status>
              </Link>
              <MatchFeedback reportId={reportId} match={match} />
            </li>
          ))}
        </ol>
      ) : (
        <Panel>
          <p>
            {pending
              ? t("matches.matchingIsInProgressRefreshAfterProcessing")
              : t("matches.noSuggestionsYet")}
          </p>
        </Panel>
      )}
      {!!dismissed.length && (
        <details>
          <summary>{t("matches.dismissedMatches")}</summary>
          <ul className="eq-list">
            {dismissed.map(({ id, title }) => (
              <li key={id}>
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
