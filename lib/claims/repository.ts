import "server-only"

import { getDatabase } from "@/lib/db"
import { challengeQuestions } from "@/lib/ownership/details"
import {
  getOwnershipChallenge,
  openAnswersOrNull,
  readClaimAnswers,
  readClaimSignals,
  recordEvidenceView,
} from "@/lib/ownership/repository"
import { submittedAnswers } from "@/lib/ownership/sealed"
import type { ClaimSignal, OwnershipAssessment } from "@/lib/ownership/model"
import type { ClaimStatus } from "@/lib/workspace/model"
import { getListing } from "@/lib/reports/repository"
import { isReportId } from "@/lib/reports/validation"
import { openEvidence } from "./crypto"
import { WORKFLOW_PAGE_SIZE } from "./model"
import type { ClaimDetail, ClaimSource, ClaimSummary } from "./model"

type ClaimAudience = "Reporter" | "Custodian"

export async function canStartClaim(actorId: string, source: ClaimSource) {
  if (
    !isReportId(source.foundId) ||
    (source.sourceId !== null && !isReportId(source.sourceId)) ||
    (source.candidateId !== null && !isReportId(source.candidateId))
  )
    return false

  const sql = getDatabase()
  const [row] = await sql`
    SELECT equista.claim_entry_eligible(${actorId}, ${source.foundId}, ${source.sourceId}, ${source.candidateId}) AS eligible
  `
  return row.eligible === true
}

/**
 * What the claim form needs. `questions` holds only what the claimant may read. When
 * `questionsUnavailable` is true the item has questions this server cannot open, so a claim
 * cannot be submitted yet.
 */
export async function getClaimEntry(actorId: string, source: ClaimSource) {
  if (!(await canStartClaim(actorId, source))) return null
  const sql = getDatabase()
  const [found, challenge, lostReports] = await Promise.all([
    getListing(source.foundId),
    getOwnershipChallenge(actorId, source),
    sql`
      SELECT lost.id, lost.title, (lost.event_at AT TIME ZONE 'Asia/Colombo')::date::text AS "eventDate"
      FROM equista.current_reports AS lost
      WHERE lost.owner_id = ${actorId} AND lost.kind = 'Lost'
        AND equista.claim_lost_eligible(${actorId}, ${source.foundId}, lost.id)
      ORDER BY lost.event_at DESC, lost.id
    `,
  ])
  if (found?.kind !== "Found" || !challenge) return null
  return {
    found,
    questions: challengeQuestions(challenge.details),
    questionsUnavailable: challenge.unavailable,
    lostReports: lostReports as {
      id: string
      title: string
      eventDate: string
    }[],
  }
}

export async function listClaims(
  actorId: string,
  audience: ClaimAudience,
  {
    status = null,
    page = 1,
    limit = WORKFLOW_PAGE_SIZE,
    oldestFirst = false,
  }: {
    status?: ClaimStatus | null
    page?: number
    limit?: number
    /** For work queues, where the longest waiting claim comes first. */
    oldestFirst?: boolean
  } = {}
) {
  const staff = audience === "Custodian"
  const sql = getDatabase()
  const rows = await sql`
    SELECT claim.id, item.title, claim.status, claimant.display_name AS "claimantName",
      claim.created_at AS at, CASE WHEN NOT conflict.found THEN instant.state END AS instant,
      conflict.found AS "reviewConflict",
      encode(answers.ciphertext, 'hex') AS ciphertext, encode(answers.nonce, 'hex') AS nonce,
      answers.key_version AS "keyVersion"
    FROM equista.claims AS claim
    JOIN equista.profiles AS actor ON actor.id = ${actorId}
    JOIN equista.profiles AS claimant ON claimant.id = claim.claimant_id
    CROSS JOIN LATERAL equista.claim_item_text(claim.id, ${staff}) AS item
    CROSS JOIN LATERAL (SELECT CASE WHEN ${staff}
      THEN equista.claim_instant_state(claim.id) END AS state) AS instant
    CROSS JOIN LATERAL (SELECT CASE WHEN ${staff}
      THEN equista.claim_review_conflict(actor.id, claim.id) ELSE false END AS found) AS conflict
    LEFT JOIN LATERAL equista.read_claim_answers(actor.id, claim.id) AS answers
      ON ${staff} AND answers.question_count > 0 AND NOT conflict.found
    WHERE (CASE WHEN ${staff} THEN actor.role = 'Custodian' ELSE claim.claimant_id = actor.id END)
      -- For staff, an automatic approval that somebody else disputes waits like a new claim.
      AND (${status}::equista.claim_status IS NULL OR ${status} =
        CASE WHEN instant.state = 'contested' THEN 'Pending' ELSE claim.status END)
    ORDER BY CASE WHEN ${oldestFirst} THEN claim.created_at END, claim.created_at DESC, claim.id DESC
    LIMIT ${limit + 1} OFFSET ${(page - 1) * limit}
  `
  return {
    claims: rows
      .slice(0, limit)
      .map(({ ciphertext, nonce, keyVersion, ...claim }) => ({
        ...claim,
        band: ciphertext
          ? (openAnswersOrNull(claim.id, { ciphertext, nonce, keyVersion })
              ?.assessment.band ?? null)
          : null,
      })) as ClaimSummary[],
    hasMore: rows.length > limit,
  }
}

export async function getClaimDetail(
  actorId: string,
  claimId: string,
  audience: ClaimAudience
) {
  if (!isReportId(claimId)) return null
  const staff = audience === "Custodian"
  const sql = getDatabase()
  const [row] = await sql`
    SELECT claim.id, claim.status, claim.created_at AS at, claim.decision_reason AS reason,
      claimant.display_name AS "claimantName", claim.linked_lost_verified AS "linkedLostVerified",
      equista.claim_instant_state(claim.id) AS instant,
      found.revision AS "foundRevision", found.hidden AS "foundHidden", found.status AS "foundStatus",
      CASE WHEN ${staff} OR claim.status = 'Approved' THEN
        (SELECT place.name FROM equista.desk_items AS desk
        JOIN equista.desk_locations AS place ON place.id = desk.location_id
        WHERE desk.report_id = found.id AND desk.ended_at IS NULL) END AS "deskPlace",
      item.title, CASE WHEN ${staff} AND NOT equista.claim_review_conflict(actor.id, claim.id)
        THEN found.private_details END AS "foundDetails",
      (SELECT jsonb_build_object('reportId', found.id, 'revision', found.revision)
        FROM equista.report_photo_access(actor.id, found.id, found.revision) AS photo
        WHERE photo.variant = 'clear') AS "foundPhoto",
      (SELECT jsonb_build_object('reportId', lost.id, 'revision', lost.revision)
        FROM equista.report_photo_access(actor.id, lost.id, lost.revision) AS photo
        WHERE photo.variant = 'clear') AS "lostPhoto",
      CASE WHEN ${staff} AND NOT equista.claim_review_conflict(actor.id, claim.id)
        THEN equista.claimant_owns_item_tag(actor.id, claim.id)
        ELSE false END AS "claimantOwnsTag",
      CASE WHEN ${staff} THEN equista.claim_review_conflict(actor.id, claim.id)
        ELSE false END AS "reviewConflict",
      CASE WHEN ${staff} THEN equista.claim_can_approve(claim.id) ELSE false END AS "canApprove",
      jsonb_build_object('id', found.id, 'kind', found.kind, 'title', item.title,
        'summary', item.summary, 'categoryId', found.category_id, 'categoryName', found.category_name,
        'zoneId', found.zone_id, 'zoneName', found.zone_name,
        'eventDate', (found.event_at AT TIME ZONE 'Asia/Colombo')::date) AS found,
      CASE WHEN lost.id IS NOT NULL THEN jsonb_build_object('id', lost.id, 'title', lost.title,
        'revision', lost.revision, 'status', lost.status, 'hidden', lost.hidden,
        'first', (SELECT equista.lost_report_since(lost.id) < listed.created_at
          FROM equista.reports AS listed WHERE listed.id = found.id)) END AS lost,
      COALESCE((
        SELECT jsonb_agg(jsonb_build_object('id', handover.id, 'at', handover.occurred_at,
          'outcome', handover.outcome, 'note', handover.note)
          ORDER BY handover.occurred_at DESC, handover.id DESC)
        FROM equista.handovers AS handover WHERE handover.claim_id = claim.id
      ), '[]'::jsonb) AS handovers
    FROM equista.claims AS claim
    JOIN equista.profiles AS actor ON actor.id = ${actorId}
    JOIN equista.profiles AS claimant ON claimant.id = claim.claimant_id
    JOIN equista.current_reports AS found ON found.id = claim.found_report_id
    CROSS JOIN LATERAL equista.claim_item_text(claim.id, ${staff}) AS item
    LEFT JOIN equista.current_reports AS lost ON lost.id = claim.lost_report_id
    WHERE claim.id = ${claimId}
      AND (CASE WHEN ${staff} THEN actor.role = 'Custodian' ELSE claim.claimant_id = actor.id END)
  `
  if (!row) return null

  const detail = row as Pick<ClaimDetail, "canApprove" | "reviewConflict"> &
    Omit<ClaimDetail, "canApprove" | "reviewConflict">
  const reviewing = staff && !detail.reviewConflict
  const [proof, signals] = await Promise.all([
    readClaimProof(actorId, claimId),
    reviewing ? readClaimSignals(actorId, claimId) : [],
    reviewing && recordEvidenceView(actorId, claimId),
  ])
  const assessment = reviewing ? (proof.record?.assessment ?? null) : null
  return {
    ...detail,
    // Another claim on the item is not the claimant's business. A custodian who takes part in it
    // must not learn that the answers were right, and an automatic approval or a reason says so.
    instant: detail.reviewConflict ? null
      : !staff && detail.instant === "contested" ? "open" : detail.instant,
    reason: detail.reviewConflict ? null : detail.reason,
    band:
      reviewing && proof.questionCount > 0
        ? (proof.record?.assessment.band ?? null)
        : null,
    evidence: proof.evidence,
    submittedAnswers:
      proof.record && proof.questionCount > 0
        ? submittedAnswers(proof.record)
        : [],
    answersUnavailable: proof.answersUnavailable,
    assessment,
    signals: signalsAtClaim(signals, assessment),
    canApprove: detail.canApprove && !detail.reviewConflict && proof.complete,
  } satisfies ClaimDetail
}

/** Somebody who joins the staff after sending a claim had not seen the details when they answered. */
function signalsAtClaim(signals: ClaimSignal[], assessment: OwnershipAssessment | null) {
  if (typeof assessment?.insider !== "boolean") return signals
  const others = signals.filter(({ kind }) => kind !== "may_know_details")
  return assessment.insider ? [...others, { kind: "may_know_details" } as const] : others
}

export async function getHandoverTarget(actorId: string, claimId: string) {
  if (!isReportId(claimId)) return null
  const sql = getDatabase()
  const [row] = await sql`
    SELECT claim.id, claim.status, claimant.display_name AS "claimantName", found.title,
      found.hidden AS "foundHidden", found.status AS "foundStatus", found.id AS "foundId",
      equista.claim_instant_state(claim.id) AS instant,
      equista.claim_tag_of_another(claim.id) AS "tagOfAnother",
      (SELECT place.name FROM equista.desk_items AS desk
        JOIN equista.desk_locations AS place ON place.id = desk.location_id
        WHERE desk.report_id = found.id AND desk.ended_at IS NULL) AS "deskPlace"
    FROM equista.claims AS claim
    JOIN equista.profiles AS actor
      ON actor.id = ${actorId} AND actor.role = 'Custodian'
    JOIN equista.profiles AS claimant ON claimant.id = claim.claimant_id
    JOIN equista.current_reports AS found ON found.id = claim.found_report_id
    WHERE claim.id = ${claimId}
      AND NOT equista.claim_review_conflict(actor.id, claim.id)
  `
  return (
    (row as
      | (Pick<ClaimSummary, "id" | "status" | "claimantName" | "title" | "instant"> &
          Pick<ClaimDetail, "foundHidden" | "foundStatus" | "deskPlace"> & {
            foundId: string
            /** Its QR tag was registered by somebody else than the claimant. */
            tagOfAnother: boolean
          })
      | undefined) ?? null
  )
}

export async function getReviewCounts(actorId: string) {
  const sql = getDatabase()
  const [row] = await sql`
    SELECT
      (SELECT count(*)::int FROM equista.claims
        WHERE status = 'Pending' OR equista.claim_instant_state(id) = 'contested') AS pending,
      (SELECT count(*)::int FROM equista.claims AS claim
        JOIN equista.reports AS found ON found.id = claim.found_report_id
        WHERE claim.status = 'Approved' AND NOT equista.claim_review_conflict(${actorId}, claim.id)
          AND equista.claim_instant_state(claim.id) IS DISTINCT FROM 'contested'
          AND found.status = 'Open' AND NOT found.hidden) AS approved,
      (SELECT count(*)::int FROM equista.listings_to_check WHERE owner_id <> ${actorId}) AS listings
    WHERE EXISTS (SELECT 1 FROM equista.profiles WHERE id = ${actorId} AND role = 'Custodian')
  `
  return (
    (row as
      { pending: number; approved: number; listings: number } | undefined) ?? {
      pending: 0,
      approved: 0,
      listings: 0,
    }
  )
}

export async function readClaimEvidence(actorId: string, claimId: string) {
  const sql = getDatabase()
  const [row] = await sql`
    SELECT encode(ciphertext, 'hex') AS ciphertext, encode(nonce, 'hex') AS nonce, key_version AS "keyVersion"
    FROM equista.read_claim_evidence(${actorId}, ${claimId})
  `
  if (!row) return null
  try {
    return openEvidence(
      {
        ciphertext: Buffer.from(row.ciphertext, "hex"),
        nonce: Buffer.from(row.nonce, "hex"),
        keyVersion: row.keyVersion,
      },
      process.env.CLAIM_EVIDENCE_KEYS
    )
  } catch {
    return null
  }
}

/**
 * Everything a claimant offered as proof. `complete` is false when any part of it cannot be
 * opened, because nobody should approve a claim on evidence they could not read.
 */
export async function readClaimProof(actorId: string, claimId: string) {
  const [statement, answers] = await Promise.all([
    readClaimEvidence(actorId, claimId),
    readClaimAnswers(actorId, claimId),
  ])
  const questionCount = answers?.questionCount ?? 0
  const answersUnavailable = questionCount > 0 && !answers?.record
  const evidence =
    statement ??
    (questionCount > 0 && !(await hasClaimEvidence(claimId)) ? "" : null)
  return {
    evidence,
    questionCount,
    record: answers?.record ?? null,
    answersUnavailable,
    complete: evidence !== null && !answersUnavailable,
  }
}

async function hasClaimEvidence(claimId: string) {
  const sql = getDatabase()
  const [row] = await sql`
    SELECT EXISTS (SELECT 1 FROM equista.claim_evidence WHERE claim_id = ${claimId}) AS present
  `
  return row.present === true
}

type Sealed = { ciphertext: Buffer; nonce: Buffer; keyVersion: number }

export async function runSubmitClaim(input: {
  actorId: string
  id: string
  foundId: string
  lostId: string | null
  sourceId: string | null
  candidateId: string | null
  evidence: Sealed | null
  /** Null when the claim could not be prepared; the database then explains why. */
  answers: {
    stamp: string | null
    attempt: number
    questionCount: number
    sealed: Sealed
  } | null
}) {
  const { evidence, answers } = input
  const sql = getDatabase()
  const [row] = await sql`
    SELECT equista.submit_claim(${input.actorId}, ${input.id}, ${input.foundId}, ${input.lostId}, ${input.sourceId}, ${input.candidateId},
      decode(${evidence?.ciphertext.toString("hex") ?? null}, 'hex'), decode(${evidence?.nonce.toString("hex") ?? null}, 'hex'),
      ${evidence?.keyVersion ?? null},
      ${answers?.stamp ?? null}, ${answers?.attempt ?? null}, ${answers?.questionCount ?? 0},
      decode(${answers?.sealed.ciphertext.toString("hex") ?? null}, 'hex'), decode(${answers?.sealed.nonce.toString("hex") ?? null}, 'hex'),
      ${answers?.sealed.keyVersion ?? null}) AS result
  `
  return row.result as string
}

/**
 * What a finder wrote about an item: titles, descriptions and private notes of every revision.
 * For rules on this server only.
 */
export async function readFinderWords(foundId: string) {
  const sql = getDatabase()
  const [row] = await sql`
    SELECT report.current_revision AS revision,
      (SELECT jsonb_agg(concat_ws(E'\n', rev.title, rev.safe_summary, rev.private_details))
        FROM equista.report_revisions AS rev WHERE rev.report_id = report.id) AS texts
    FROM equista.reports AS report WHERE report.id = ${foundId}
  `
  return row as { revision: number; texts: string[] }
}

export async function runInstantApproval(input: {
  actorId: string
  id: string
  foundRevision: number
  rule: string
  keyHex: string
}) {
  const sql = getDatabase()
  const [row] = await sql`
    SELECT equista.approve_claim_instantly(${input.actorId}, ${input.id}, ${input.foundRevision}, ${input.rule},
      decode(${input.keyHex}, 'hex')) AS result
  `
  return row.result as string
}

export async function runConfirmApproval(actorId: string, id: string) {
  const sql = getDatabase()
  const [row] = await sql`SELECT equista.confirm_claim_approval(${actorId}, ${id}) AS result`
  return row.result as string
}

export async function runWithdrawClaim(actorId: string, id: string) {
  const sql = getDatabase()
  const [row] =
    await sql`SELECT equista.withdraw_claim(${actorId}, ${id}) AS result`
  return row.result as string
}

export async function runDecideClaim(input: {
  actorId: string
  id: string
  decision: string
  reason: string
  foundRevision: number | null
  lostRevision: number | null
  verifyLost: boolean
  keyHex: string | null
}) {
  const sql = getDatabase()
  const [row] = await sql`
    SELECT equista.decide_claim(${input.actorId}, ${input.id}, ${input.decision}, ${input.reason},
      ${input.foundRevision}, ${input.lostRevision},
      ${input.verifyLost}, decode(${input.keyHex}, 'hex')) AS result
  `
  return row.result as string
}

export async function runRecordHandover(input: {
  actorId: string
  id: string
  attempt: string
  outcome: string
  at: string
  note: string
  pin: string | null
  keyHex: string | null
}) {
  const sql = getDatabase()
  const [row] = await sql`
    SELECT equista.record_handover(${input.actorId}, ${input.id}, ${input.attempt}, ${input.outcome}, ${input.at}, ${input.note},
      ${input.pin}, decode(${input.keyHex}, 'hex')) AS result
  `
  return row.result as string
}

export async function runRegenerateHandoverCode(
  actorId: string,
  id: string,
  keyHex: string
) {
  const sql = getDatabase()
  const [row] = await sql`
    SELECT equista.regenerate_handover_code(${actorId}, ${id}, decode(${keyHex}, 'hex')) AS result
  `
  return row.result as string
}
