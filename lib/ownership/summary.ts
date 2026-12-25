/**
 * What fits and what does not in a claim, as message keys with values so that it works in every
 * language. Fixed rules on our own server: ownership evidence never goes to an AI provider.
 * It states facts and leaves the decision to the reader.
 */
import { isProof } from "./model.ts"
import type { ClaimSignal, OwnershipAssessment } from "./model.ts"

export type SummaryLine =
  | {
      key:
        | "provedAll" | "different" | "compare" | "weakRight" | "rivals" | "notSure"
      values: { count: number }
    }
  | { key: "provedSome"; values: { count: number; total: number } }
  | { key: "differentOne" | "compareOne"; values: { question: string } }
  | { key: "mayKnow" | "lostFirst" | "lostLater" | "noLost" | "newWords" | "onlyPublic" }

const MOST_LINES = 4

export function claimSummary({
  assessment,
  signals,
  hasStatement,
  lostFirst,
}: {
  assessment: OwnershipAssessment | null
  signals: ClaimSignal[]
  hasStatement: boolean
  /** Whether their linked lost report already read like this before the listing. Null when none is linked. */
  lostFirst: boolean | null
}): SummaryLine[] {
  const answers = assessment?.answers ?? []
  const lines: SummaryLine[] = []
  const having = (verdict: string) => answers.filter((answer) => answer.verdict === verdict)

  const proved = answers.filter(isProof).length
  if (proved > 0)
    lines.push(
      proved === answers.length
        ? { key: "provedAll", values: { count: proved } }
        : { key: "provedSome", values: { count: proved, total: answers.length } }
    )
  for (const [verdict, one, more] of [
    ["wrong", "differentOne", "different"],
    ["compare", "compareOne", "compare"],
  ] as const) {
    const found = having(verdict)
    if (found.length === 1) lines.push({ key: one, values: { question: found[0].question } })
    else if (found.length > 1) lines.push({ key: more, values: { count: found.length } })
  }
  if (answers.length === 0 && assessment && hasStatement)
    lines.push({ key: assessment.statement.newTerms.length > 0 ? "newWords" : "onlyPublic" })
  const mayKnow = signals.some(({ kind }) => kind === "may_know_details")
  if (mayKnow) lines.push({ key: "mayKnow" })
  for (const signal of signals)
    if (signal.kind === "competing_claims")
      lines.push({ key: "rivals", values: { count: signal.count } })
  // Right, but easy to guess or written in the listing.
  const weak = having("hidden").length + having("prior").length - proved + having("public").length
  if (weak > 0 && !mayKnow) lines.push({ key: "weakRight", values: { count: weak } })
  if (lostFirst) lines.push({ key: "lostFirst" })
  const unsure = having("unsure").length
  if (unsure > 0) lines.push({ key: "notSure", values: { count: unsure } })
  // The page says these further down, so they only join a summary that would be too short.
  if (lines.length < 2 && !lostFirst) lines.push({ key: lostFirst === null ? "noLost" : "lostLater" })
  return lines.slice(0, MOST_LINES)
}
