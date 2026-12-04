import Link from "next/link"
import {
  matchConfidence,
  reportMatchHref,
  strongestMatchFactors,
} from "@/lib/matching/model"
import type { MatchSuggestion } from "@/lib/matching/repository"
import { Panel, Status } from "./ui"

export function ReportMatches({
  reportId,
  matches,
  pending,
}: {
  reportId: string
  matches: MatchSuggestion[]
  pending: boolean
}) {
  return (
    <section aria-labelledby="report-matches">
      <div className="demo-section-title">
        <h2 id="report-matches">Possible matches</h2>
      </div>
      {matches.length ? (
        <ol className="demo-list">
          {matches.map((match) => (
            <li key={match.id}>
              <Link
                className="demo-row demo-row-link"
                href={reportMatchHref(reportId, match.id)}
                prefetch={false}
              >
                <div className="demo-row-text">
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
    </section>
  )
}
