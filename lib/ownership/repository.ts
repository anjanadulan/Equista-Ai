import "server-only"

import { getDatabase } from "@/lib/db"
import type { ClaimSource } from "@/lib/claims/model"
import { isReportId } from "@/lib/reports/validation"
import { openClaimAnswers, openDetails, sealDetails } from "./sealed"
import type { SealedRow } from "./sealed"
import type { ClaimSignal, HiddenDetail, HiddenDetailsView } from "./model"

export type PhotoVariant = "clear" | "preview"

export type PhotoAccess = {
  objectKey: string
  contentType: string
  variant: PhotoVariant
}

const keys = () => process.env.CLAIM_EVIDENCE_KEYS

const sealedColumns = (row: Record<string, unknown>): SealedRow | null =>
  row.ciphertext === null ? null : (row as SealedRow)

/**
 * Which version of a report's current photo this person may see, decided in SQL. Pass
 * `opened` when the bytes are about to be served, so a review of a clear photo is audited.
 */
export async function getReportPhotoAccess(
  viewerId: string,
  reportId: string,
  revision: number,
  { opened = false } = {}
) {
  const sql = getDatabase()
  const [row] = opened
    ? await sql`
        SELECT object_key AS "objectKey", content_type AS "contentType", variant
        FROM equista.open_report_photo(${viewerId}, ${reportId}, ${revision})
      `
    : await sql`
        SELECT object_key AS "objectKey", content_type AS "contentType", variant
        FROM equista.report_photo_access(${viewerId}, ${reportId}, ${revision})
      `
  return row as PhotoAccess | undefined
}

/** Everything needed to edit a report's hidden details, or null without permission. */
export async function readHiddenDetails(actorId: string, reportId: string) {
  if (!isReportId(reportId)) return null
  const sql = getDatabase()
  const [row] = await sql`
    SELECT stamp, encode(ciphertext, 'hex') AS ciphertext, encode(nonce, 'hex') AS nonce,
      key_version AS "keyVersion", locked, owns_report AS "ownsReport", public_texts AS "publicTexts"
    FROM equista.read_ownership_details(${actorId}, ${reportId})
  `
  if (!row) return null

  let details: HiddenDetail[] = []
  let unavailable = false
  const sealed = sealedColumns(row)
  if (sealed)
    try {
      details = openDetails(reportId, sealed, keys())
    } catch {
      unavailable = true
    }
  return {
    reportId,
    stamp: row.stamp as string | null,
    details,
    editable: !row.locked,
    unavailable,
    publicTexts: row.publicTexts as string[],
    source: row.ownsReport ? ("finder" as const) : ("custodian" as const),
  }
}

/** Hidden details for the finder or a custodian. Null for everyone else. */
export async function getHiddenDetails(
  actorId: string,
  reportId: string
): Promise<HiddenDetailsView | null> {
  const row = await readHiddenDetails(actorId, reportId)
  if (!row) return null
  const { stamp, details, editable, unavailable } = row
  return { reportId, stamp, details, editable, unavailable }
}

/** Seals first, so a missing key throws before anything is written. */
export async function runSaveHiddenDetails(input: {
  actorId: string
  reportId: string
  stamp: string | null
  sealed: ReturnType<typeof sealDetails> | null
  count: number
}) {
  const { actorId, reportId, stamp, sealed, count } = input
  const sql = getDatabase()
  const [row] = await sql`
    SELECT equista.save_ownership_details(${actorId}, ${reportId}, ${stamp}, ${count},
      decode(${sealed?.ciphertext.toString("hex") ?? null}, 'hex'),
      decode(${sealed?.nonce.toString("hex") ?? null}, 'hex'), ${sealed?.keyVersion ?? null}) AS result
  `
  return row.result as string
}

/**
 * Questions, expected answers and comparison texts for one claim. Server use only: pass
 * details through challengeQuestions() before anything reaches the claimant.
 */
export async function getOwnershipChallenge(
  actorId: string,
  source: ClaimSource,
  { claimId = null, lostId = null }: { claimId?: string | null; lostId?: string | null } = {}
) {
  const sql = getDatabase()
  const [row] = await sql`
    SELECT stamp, encode(ciphertext, 'hex') AS ciphertext, encode(nonce, 'hex') AS nonce,
      key_version AS "keyVersion", attempt, insider,
      public_texts AS "publicTexts", prior_texts AS "priorTexts", other_texts AS "otherTexts"
    FROM equista.ownership_challenge(${actorId}, ${claimId}, ${source.foundId}, ${lostId},
      ${source.sourceId}, ${source.candidateId})
  `
  if (!row) return null

  let details: HiddenDetail[] = []
  let unavailable = false
  const sealed = sealedColumns(row)
  if (sealed)
    try {
      details = openDetails(source.foundId, sealed, keys())
    } catch {
      unavailable = true
    }
  return {
    stamp: row.stamp as string | null,
    details,
    unavailable,
    attempt: row.attempt as number,
    insider: row.insider as boolean,
    publicTexts: row.publicTexts as string[],
    priorTexts: row.priorTexts as string[],
    otherTexts: row.otherTexts as string[],
  }
}

/**
 * The answers of a claim, for its claimant or the reviewing custodian. Callers showing this to
 * a claimant must reduce it with submittedAnswers(). `record` is null when the answers cannot
 * be opened, or when this custodian once claimed the same item and may not read them.
 */
export async function readClaimAnswers(actorId: string, claimId: string) {
  const sql = getDatabase()
  const [row] = await sql`
    SELECT question_count AS "questionCount", encode(ciphertext, 'hex') AS ciphertext,
      encode(nonce, 'hex') AS nonce, key_version AS "keyVersion"
    FROM equista.read_claim_answers(${actorId}, ${claimId})
  `
  if (!row) return null
  const sealed = sealedColumns(row)
  return {
    questionCount: row.questionCount as number,
    record: sealed && openAnswersOrNull(claimId, sealed),
  }
}

export function openAnswersOrNull(claimId: string, row: SealedRow) {
  try {
    return openClaimAnswers(claimId, row, keys())
  } catch {
    return null
  }
}

/** Neutral facts for a custodian who may review the claim. Empty for everyone else. */
export async function readClaimSignals(actorId: string, claimId: string) {
  const sql = getDatabase()
  const [row] = await sql`
    SELECT equista.claim_signals(${actorId}, ${claimId}) AS signals
  `
  return row.signals as ClaimSignal[]
}

/** `subjectId` is a claim, or a report for a private staff note. */
export async function recordEvidenceView(
  actorId: string,
  subjectId: string,
  action: "claim_evidence_opened" | "desk_note_opened" = "claim_evidence_opened"
) {
  const sql = getDatabase()
  await sql`
    SELECT equista.record_evidence_view(${actorId}, ${action},
      ${action === "desk_note_opened" ? "report" : "claim"}, ${subjectId})
  `
}
