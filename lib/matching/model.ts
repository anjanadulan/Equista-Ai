export const matchingStates = [
  "failed",
  "queued",
  "processing",
  "complete",
  "paused",
  "superseded",
] as const

export type MatchingState = (typeof matchingStates)[number]

export function isMatchingState(value: unknown): value is MatchingState {
  return matchingStates.some((state) => state === value)
}

export const matchingLabels: Record<MatchingState, string> = {
  queued: "Queued",
  processing: "Processing",
  complete: "Complete",
  failed: "Needs review",
  paused: "Paused",
  superseded: "Inactive",
}
export const JINA_EMBEDDING_MODEL = "jina-embeddings-v5-omni-nano"
export const JINA_EMBEDDING_TASK = "text-matching"
export const JINA_EMBEDDING_DIMENSIONS = 512
export const JINA_EMBEDDING_VERSION =
  "jina-embeddings-v5-omni-nano:text-matching:512:v2"

/** A report shows at most this many suggestions, and its counts never promise more. */
export const MAX_SUGGESTIONS = 5

/** The combined-v2 band threshold, used by evaluation/wave7-* to check its recorded results. */
export const STRONG_MATCH_THRESHOLD = 0.649771

export const MATCH_RANKER = "combined-v3"

/**
 * Lowest ranking score called a strong match. Must equal "strong" in equista.match_ranker()
 * (db/migrations); tests/matching-v3-db.test.mjs compares the two.
 */
const STRONG_MATCH_SCORE = 0.79

export type MatchBand = "Strong match" | "Possible match"

/**
 * How well two reports agree. The score orders suggestions; it is not the chance that the
 * items are the same, so show this band and the reasons, never the number.
 */
export function matchConfidence(score: number): MatchBand {
  return score >= STRONG_MATCH_SCORE ? "Strong match" : "Possible match"
}

type MatchFactor = keyof typeof factorLabels

export type MatchFactors = Partial<
  Record<
    MatchFactor,
    { value: number; weight: number; found_after?: boolean; conflict?: boolean }
  >
>

const factorLabels = {
  image: "Photo similarity",
  photoText: "Photo matches description",
  text: "Description similarity",
  lexical: "Similar wording",
  item: "Same item type",
  color: "Same colour",
  material: "Same material",
  shape: "Same shape",
  feature: "Same details",
  location: "Same campus zone",
  time: "Close event times",
}

const conflictLabels: Partial<Record<MatchFactor, string>> = {
  item: "Different item type",
  color: "Different colour",
  material: "Different material",
  shape: "Different shape",
  time: "Found before it was lost",
}

/** Partial agreement: a near colour, a neighbouring zone, a related kind of item. */
const partialLabels: Partial<Record<MatchFactor, string>> = {
  item: "Similar item type",
  color: "Similar colour",
  location: "Nearby zone",
}

/** Weak similarity is not worth telling people about. */
const WORTH_MENTIONING = 0.35

export type MatchReason = { factor: MatchFactor; label: string }

/** Plain reasons for a suggestion, the most important one first. */
export function strongestMatchFactors(factors: MatchFactors): MatchReason[] {
  return (Object.keys(factorLabels) as MatchFactor[])
    .flatMap((factor) => {
      const signal = factors[factor]
      if (!signal || signal.conflict || signal.weight <= 0) return []
      const partial = signal.value < 0.8 ? partialLabels[factor] : undefined
      if (signal.value < (partial ? 0.3 : WORTH_MENTIONING)) return []
      const label =
        factor === "time" && signal.found_after
          ? "Found after it was lost"
          : (partial ?? factorLabels[factor])
      return [{ factor, label, strength: signal.value * signal.weight }]
    })
    .sort((first, second) => second.strength - first.strength)
    .map(({ factor, label }) => ({ factor, label }))
}

/** What the two reports disagree on, so people can check it themselves. */
export function matchConflicts(factors: MatchFactors): MatchReason[] {
  return (Object.keys(conflictLabels) as MatchFactor[]).flatMap((factor) => {
    const label = conflictLabels[factor]
    return factors[factor]?.conflict && label ? [{ factor, label }] : []
  })
}

export function reportMatchHref(report: string, candidate: string) {
  return "/workspace/reports/" + report + "/matches/" + candidate
}
