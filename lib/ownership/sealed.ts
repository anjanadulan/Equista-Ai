import { openEvidence, sealEvidence } from "../claims/crypto.ts"
import type {
  ChallengeAnswer,
  HiddenDetail,
  OwnershipAssessment,
  SubmittedAnswer,
} from "./model.ts"

export type SealedRow = {
  ciphertext: string
  nonce: string
  keyVersion: number
}

/** What a claim keeps for good: the questions as asked, the answers and their assessment. */
export type ClaimAnswerRecord = {
  details: HiddenDetail[]
  answers: ChallengeAnswer[]
  assessment: OwnershipAssessment
}

/**
 * The report or claim id is sealed inside the record and checked on opening, so a row copied
 * onto another report or claim in the database is refused. The database writes ids in small
 * letters, and a form can send them in capitals.
 */
function seal(subject: string, record: object, keys: string | undefined) {
  return sealEvidence(JSON.stringify({ subject: subject.toLowerCase(), ...record }), keys)
}

function open(subject: string, row: SealedRow, keys: string | undefined) {
  const record = JSON.parse(
    openEvidence(
      {
        ciphertext: Buffer.from(row.ciphertext, "hex"),
        nonce: Buffer.from(row.nonce, "hex"),
        keyVersion: row.keyVersion,
      },
      keys
    )
  )
  if (record.subject !== subject.toLowerCase())
    throw new Error("Sealed record belongs to something else.")
  return record
}

export const sealDetails = (
  reportId: string,
  details: HiddenDetail[],
  keys: string | undefined
) => seal(reportId, { details }, keys)

export const openDetails = (
  reportId: string,
  row: SealedRow,
  keys: string | undefined
) => open(reportId, row, keys).details as HiddenDetail[]

export const sealClaimAnswers = (
  claimId: string,
  record: ClaimAnswerRecord,
  keys: string | undefined
) => seal(claimId, record, keys)

export const openClaimAnswers = (
  claimId: string,
  row: SealedRow,
  keys: string | undefined
) => open(claimId, row, keys) as ClaimAnswerRecord

/** What the claimant wrote, without anything that says whether it was right. */
export function submittedAnswers({
  details,
  answers,
}: ClaimAnswerRecord): SubmittedAnswer[] {
  const given = new Map(answers.map(({ id, answer }) => [id, answer]))
  return details.map(({ id, question }) => ({
    question,
    answer: given.get(id) ?? null,
  }))
}
