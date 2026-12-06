import Link from "next/link"
import {
  matchConfidence,
  reportMatchHref,
  strongestMatchFactors,
} from "@/lib/matching/model"
import { listDismissedMatches, type MatchSuggestion } from "@/lib/matching/repository"
import { saveMatchFeedback } from "@/lib/matching/feedback-actions"
import { requireViewer } from "@/lib/auth/viewer"
import { Panel, Status } from "./ui"

export function MatchFeedback({ reportId, match }: { reportId: string; match: MatchSuggestion }) {
  return (
    <form action={saveMatchFeedback.bind(null, reportId, match.id)}>
      {match.confirmed && <Status>Marked as your item</Status>}
      <button type="submit" name="verdict" value="confirmed">This is it</button>
      <fieldset>
        <legend>Reason (optional)</legend>
        {[
          ["different_item", "Different item"],
          ["wrong_colour", "Wrong colour"],
          ["wrong_place", "Wrong place"],
          ["other", "Other"],
        ].map(([value, label]) => (
          <label className="eq-status" key={value}>
            <input type="radio" name="reason" value={value} /> {label}
          </label>
        ))}
      </fieldset>
      <button type="submit" name="verdict" value="rejected">Not my item</button>
    </form>
  )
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
  const viewer = await requireViewer("/workspace/reports/" + reportId, "Reporter")
  const dismissed = await listDismissedMatches(viewer.id, reportId)
  return (
    <section aria-labelledby="report-matches">
      <div className="eq-section-title">
        <h2 id="report-matches">Possible matches</h2>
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
                      .map(({ label }) => label)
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
              ? "Matching is in progress. Refresh after processing to check for suggestions."
              : "No suggestions yet."}
          </p>
        </Panel>
      )}
      {!!dismissed.length && (
        <details>
          <summary>Dismissed matches</summary>
          <ul className="eq-list">
            {dismissed.map(({ id, title }) => (
              <li key={id}>
                <span>{title}</span>
                <form action={saveMatchFeedback.bind(null, reportId, id)}>
                  <button type="submit" name="verdict" value="confirmed">This is it</button>
                </form>
              </li>
            ))}
          </ul>
        </details>
      )}
    </section>
  )
}
