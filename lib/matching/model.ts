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
export const STRONG_MATCH_THRESHOLD = 0.649771

export function matchConfidence(score: number) {
  return score >= STRONG_MATCH_THRESHOLD ? "Strong match" : "Possible match"
}

type MatchFactor = keyof typeof factorLabels

export type MatchFactors = Partial<
  Record<MatchFactor, { value: number; weight: number; found_after?: boolean }>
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
  location: "Same campus zone",
  time: "Close event times",
}

export function strongestMatchFactors(factors: MatchFactors) {
  return (Object.keys(factorLabels) as MatchFactor[])
    .flatMap((factor) => {
      const signal = factors[factor]
      const label =
        factor === "location" && signal?.value === 0.5
          ? "Nearby zone"
          : factor === "time" && signal?.found_after
            ? "Found after it was lost"
            : factorLabels[factor]
      return signal && signal.value > 0 && signal.weight > 0
        ? [
            {
              factor,
              label,
              contribution: signal.value * signal.weight,
            },
          ]
        : []
    })
    .sort((first, second) => second.contribution - first.contribution)
}

export function reportMatchHref(report: string, candidate: string) {
  return "/workspace/reports/" + report + "/matches/" + candidate
}
