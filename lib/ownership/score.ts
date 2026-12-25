/**
 * Scores ownership answers. Pure and deterministic, and it never leaves this machine:
 * ownership evidence must not reach an AI provider. The result helps a custodian decide.
 * Only the stricter rule in instant.ts can approve a claim. See docs/ownership-proof.md.
 */
import {
  addsToPublic,
  answerKind,
  compareAnswer,
  GUESS_LIST,
  isObvious,
  isUnsure,
  isYesNo,
  numbers,
  revealsAnswer,
  sameTerm,
  statedBefore,
  terms,
} from "./compare.ts"
import type { Comparison } from "./compare.ts"
import { isProof } from "./model.ts"
import type {
  AnswerVerdict,
  AssessedAnswer,
  ChallengeAnswer,
  HiddenDetail,
  OwnershipAssessment,
  OwnershipBand,
} from "./model.ts"

/**
 * Assumptions, not measurements. Every bit in an assessment comes from this table.
 * docs/ownership-proof.md explains each value and how to replace them with real ones.
 */
export const EVIDENCE_MODEL = {
  /** A real owner answers a question about their own item correctly this often. */
  ownerRight: 0.9,
  /** Chance that a stranger's single guess is right. `choice` is 1 / number of options. */
  luckyGuess: {
    color: 0.15, // about ten common colours, and black or blue come up most
    number: 0.2, // small counts such as 1 to 5
    longNumber: 0.05, // three or more digits, often still a round number or a year
    text: 0.1, // free wording, but stickers, names and scratches are common
    yesNo: 0.5, // also left or right, big or small, and what the question itself names
  },
  /** An answer written down before the listing existed is this much harder to get by luck. */
  priorGuessFactor: 0.5,
  /** Honest doubt costs a little, and less than an average blind guess that the app can read. */
  unsureBits: -0.25,
} as const

/** Lowest total bits for each band. `strong` also needs two answers that prove something. */
export const BAND_LIMITS = { strong: 4.5, mixed: 1.5 } as const

const round = (value: number) => Math.round(value * 100) / 100 || 0

/** `yesNo`: the answer is a plain yes, no or nothing, whatever else would also be right. */
export function guessChance(detail: HiddenDetail, yesNo = isYesNo(detail)) {
  const { luckyGuess } = EVIDENCE_MODEL
  if (yesNo || isObvious(detail)) return luckyGuess.yesNo
  const kind = answerKind(detail)
  if (kind === "choice") return 1 / Math.max(2, detail.options.length)
  if (kind === "color") return luckyGuess.color
  if (kind === "number")
    return detail.answers.every((answer) =>
      [...numbers(answer)].some((value) => value.length >= 3)
    )
      ? luckyGuess.longNumber
      : luckyGuess.number
  return luckyGuess.text
}

function bitsFor(
  detail: HiddenDetail,
  verdict: AnswerVerdict,
  { guesses, yesNo }: Pick<Comparison, "guesses" | "yesNo">
) {
  const { ownerRight, priorGuessFactor, unsureBits } = EVIDENCE_MODEL
  if (verdict === "public") return 0
  // A list must never be better than honest doubt.
  if (verdict === "compare") return guesses >= GUESS_LIST ? unsureBits : 0
  const chance = guessChance(detail, yesNo || (verdict === "wrong" && isYesNo(detail)))
  if (verdict === "wrong")
    return round(Math.log2((1 - ownerRight) / (1 - chance)))
  const lucky =
    Math.min(1, chance * guesses) * (verdict === "prior" ? priorGuessFactor : 1)
  // Naming every possible answer proves nothing, but a right answer never counts against you.
  return Math.max(0, round(Math.log2(ownerRight / lucky)))
}

export function ownershipBand(
  bits: number,
  proving: number,
  attempt: number
): OwnershipBand {
  if (bits >= BAND_LIMITS.strong && proving >= 2 && attempt === 1)
    return "strong"
  if (bits >= BAND_LIMITS.mixed) return "mixed"
  return bits > 0 ? "weak" : "none"
}

export type OwnershipInput = {
  details: HiddenDetail[]
  answers: ChallengeAnswer[]
  /** Every public text of the found report, over all revisions. */
  publicTexts: string[]
  /** The claimant's own lost report as it read before the found report was listed. */
  priorTexts: string[]
  /** Their other lost reports from before that moment, only to notice sprayed answers. */
  otherTexts?: string[]
  /** The app may already have shown this person the hidden details. */
  insider: boolean
  attempt: number
  statement: string
}

export function assessOwnership({
  details,
  answers,
  publicTexts,
  priorTexts,
  otherTexts,
  insider,
  attempt,
  statement,
}: OwnershipInput): OwnershipAssessment {
  const given = new Map(answers.map(({ id, answer }) => [id, answer]))

  const assessed = details.map((detail): AssessedAnswer => {
    const answer = given.get(detail.id)?.trim() || null
    const base = {
      id: detail.id,
      question: detail.question,
      answer,
      expected: detail.answers[0],
      offers: 0,
    }
    // An option of a choice may be called "Unknown", and picking it is an answer.
    if (answer === null || (detail.kind !== "choice" && isUnsure(answer)))
      return { ...base, verdict: "unsure", bits: EVIDENCE_MODEL.unsureBits }

    const comparison = compareAnswer(detail, answer)
    const { right, contradicts, guesses, offers, yesNo } = comparison
    // The claimant also reads the other questions, so those count as shown.
    const shown = [
      ...publicTexts,
      ...details.flatMap(({ id, question }) =>
        id === detail.id ? [] : [question]
      ),
    ]
    const judge = (): AnswerVerdict => {
      if (!right) return contradicts ? "wrong" : "compare"
      // First, because staff can write a lost report after seeing the item and before logging it.
      if (insider) return "public"
      if (guesses >= GUESS_LIST) return "compare"
      if (!yesNo && !isObvious(detail) && statedBefore(detail, priorTexts, otherTexts)) return "prior"
      return revealsAnswer(detail, shown) ||
        (!yesNo && !addsToPublic(detail, answer, shown))
        ? "public"
        : "hidden"
    }
    const verdict = judge()
    return { ...base, verdict, bits: bitsFor(detail, verdict, comparison), offers }
  })

  const bits = round(assessed.reduce((total, answer) => total + answer.bits, 0))
  const proving = assessed.filter(isProof).length
  const shownTerms = [...terms(publicTexts.join("\n"))]
  const publicTerms: string[] = []
  const newTerms: string[] = []
  for (const term of terms(statement))
    (shownTerms.some((shown) => sameTerm(shown, term))
      ? publicTerms
      : newTerms
    ).push(term)

  return {
    version: "ownership-v1",
    insider,
    band: ownershipBand(bits, proving, attempt),
    bits,
    attempt,
    answers: assessed,
    statement: { publicTerms, newTerms },
  }
}
