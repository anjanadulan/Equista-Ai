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
  "jina-embeddings-v5-omni-nano:text-matching:512:v1"

type MatchFactor = "image" | "text" | "location" | "time"

export type MatchFactors = Partial<
  Record<MatchFactor, { value: number; weight: number }>
>

const factorLabels: Record<MatchFactor, string> = {
  image: "Photo similarity",
  text: "Description similarity",
  location: "Same campus zone",
  time: "Close event times",
}

export function strongestMatchFactors(factors: MatchFactors) {
  return (Object.keys(factorLabels) as MatchFactor[])
    .flatMap((factor) => {
      const signal = factors[factor]
      return signal && signal.value > 0
        ? [
            {
              factor,
              label: factorLabels[factor],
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
