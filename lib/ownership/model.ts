/** Shared types for leak-aware ownership checks. See docs/ownership-proof.md. */

export const MAX_HIDDEN_DETAILS = 4
export const DETAIL_QUESTION_LIMIT = 160
export const DETAIL_ANSWER_LIMIT = 160
/** Accepted answers per detail: the main one and other wordings of it. */
export const MAX_ACCEPTED_ANSWERS = 5
export const MIN_CHOICE_OPTIONS = 2
export const MAX_CHOICE_OPTIONS = 6

/** How an answer is compared. `choice` shows the claimant fixed options. */
export type DetailKind = "choice" | "color" | "number" | "text"

/** One fact about a found item that is never shown to people browsing or matched. */
export type HiddenDetail = {
  id: string
  kind: DetailKind
  /** Must not give the answer away. */
  question: string
  /** Accepted answers. The first one is shown to staff. */
  answers: string[]
  /** Only for `choice`: every option, the right one included. */
  options: string[]
  source: "finder" | "custodian" | "assistant"
}

/** What a claimant is allowed to see: never `answers`. */
export type ChallengeQuestion = Pick<
  HiddenDetail,
  "id" | "kind" | "question" | "options"
>

export type ChallengeAnswer = { id: string; answer: string | null }

/**
 * - `prior`: right, and already in the claimant's own lost report before this item was listed
 * - `hidden`: right, and never shown to them in the app
 * - `public`: right, but anyone could read it in the listing, so it proves nothing
 * - `compare`: cannot be recognised, or names three or more things, so only a person can judge it
 * - `wrong`: says something else, such as another colour, or no instead of yes
 */
export type AnswerVerdict =
  | "prior"
  | "hidden"
  | "public"
  | "compare"
  | "wrong"
  | "unsure"

export type AssessedAnswer = {
  id: string
  question: string
  answer: string | null
  expected: string
  verdict: AnswerVerdict
  /** Evidence in bits: positive supports ownership, negative counts against it. */
  bits: number
  /** How many things it could be read as offering: "red or blue" is two, no answer is 0. */
  offers: number
}

/**
 * What an answer must be worth to count as proof: a stranger gets it by luck less than three
 * times in ten. A yes or no, one of three options, or "black or blue" does not reach it.
 */
export const PROOF_BITS = 1.6
/** What `prior` adds. It makes a good answer better, but an easy one is still no proof. */
const PRIOR_BITS = 1

/** Whether an answer is worth enough to count as proof. */
export const isProof = ({
  verdict,
  bits,
}: Pick<AssessedAnswer, "verdict" | "bits">) =>
  (verdict === "hidden" && bits >= PROOF_BITS) ||
  (verdict === "prior" && bits >= PROOF_BITS + PRIOR_BITS)

export type OwnershipBand = "strong" | "mixed" | "weak" | "none"

export type OwnershipAssessment = {
  version: "ownership-v1"
  /** Whether the app may have shown this person the details before they sent the claim. */
  insider: boolean
  band: OwnershipBand
  bits: number
  /** 1 for the first time this person answered for this item. */
  attempt: number
  answers: AssessedAnswer[]
  /** Words of the free-text statement that were already public, and the total compared. */
  statement: { publicTerms: string[]; newTerms: string[] }
}

/** Neutral context for the custodian. Never an accusation. Most of them stop an instant approval, none rejects. */
export type ClaimSignal =
  | { kind: "recent_rejections"; count: number }
  | { kind: "repeat_attempt"; attempt: number }
  | { kind: "lost_report_after_listing"; hours: number }
  | { kind: "many_open_lost_reports"; count: number }
  | { kind: "competing_claims"; count: number }
  /** Works at the desk, or the app may have shown them the details before they claimed. */
  | { kind: "may_know_details" }
  /** The item was reported by scanning a QR tag, and somebody else registered that tag. */
  | { kind: "tag_of_another" }
  /** The finder or the desk wrote the questions after this claim was sent. */
  | { kind: "sent_before_questions" }

/** One question and what the claimant wrote, safe to show back to them. */
export type SubmittedAnswer = { question: string; answer: string | null }

/** Hidden details as their author or a custodian edits them. */
export type HiddenDetailsView = {
  reportId: string
  /** Send back as `stamp` when saving. Null while there are no details. */
  stamp: string | null
  details: HiddenDetail[]
  /**
   * False once a claim is Approved or the report is no longer open. While a claim is Pending
   * a first set may be added, but existing questions stay as they are.
   */
  editable: boolean
  /** True when details exist but the server cannot open them, so saving is refused. */
  unavailable: boolean
}
