import "server-only"

import { getDatabase } from "@/lib/db"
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

export async function getClaimEntry(actorId: string, source: ClaimSource) {
  if (!(await canStartClaim(actorId, source))) return null
  const sql = getDatabase()
  const [found, lostReports] = await Promise.all([
    getListing(source.foundId),
    sql`
      SELECT lost.id, lost.title, (lost.event_at AT TIME ZONE 'Asia/Colombo')::date::text AS "eventDate"
      FROM equista.current_reports AS lost
      WHERE lost.owner_id = ${actorId} AND lost.kind = 'Lost'
        AND equista.claim_lost_eligible(${actorId}, ${source.foundId}, lost.id)
      ORDER BY lost.event_at DESC, lost.id
    `,
  ])
  if (found?.kind !== "Found") return null
  return {
    found,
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
  }: {
    status?: ClaimStatus | null
    page?: number
    limit?: number
  } = {}
) {
  const staff = audience === "Custodian"
  const sql = getDatabase()
  const rows = await sql`
    SELECT claim.id, found.title, claim.status, claimant.display_name AS "claimantName",
      claim.created_at AS at,
      CASE WHEN ${staff} THEN equista.claim_review_conflict(actor.id, claim.id)
        ELSE false END AS "reviewConflict"
    FROM equista.claims AS claim
    JOIN equista.profiles AS actor ON actor.id = ${actorId}
    JOIN equista.profiles AS claimant ON claimant.id = claim.claimant_id
    JOIN equista.current_reports AS found ON found.id = claim.found_report_id
    WHERE (CASE WHEN ${staff} THEN actor.role = 'Custodian' ELSE claim.claimant_id = actor.id END)
      AND (${status}::equista.claim_status IS NULL OR claim.status = ${status})
    ORDER BY claim.created_at DESC, claim.id DESC
    LIMIT ${limit + 1} OFFSET ${(page - 1) * limit}
  `
  return {
    claims: rows.slice(0, limit) as ClaimSummary[],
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
      found.revision AS "foundRevision", found.hidden AS "foundHidden", found.status AS "foundStatus",
      found.title, CASE WHEN ${staff} THEN found.private_details END AS "foundDetails",
      CASE WHEN ${staff} THEN equista.claimant_owns_item_tag(actor.id, claim.id)
        ELSE false END AS "claimantOwnsTag",
      CASE WHEN ${staff} THEN equista.claim_review_conflict(actor.id, claim.id)
        ELSE false END AS "reviewConflict",
      CASE WHEN ${staff} THEN equista.claim_can_approve(claim.id) ELSE false END AS "canApprove",
      jsonb_build_object('id', found.id, 'kind', found.kind, 'title', found.title,
        'summary', found.safe_summary, 'categoryId', found.category_id, 'categoryName', found.category_name,
        'zoneId', found.zone_id, 'zoneName', found.zone_name,
        'eventDate', (found.event_at AT TIME ZONE 'Asia/Colombo')::date) AS found,
      CASE WHEN lost.id IS NOT NULL THEN jsonb_build_object('id', lost.id, 'title', lost.title,
        'revision', lost.revision, 'status', lost.status, 'hidden', lost.hidden) END AS lost,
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
    LEFT JOIN equista.current_reports AS lost ON lost.id = claim.lost_report_id
    WHERE claim.id = ${claimId}
      AND (CASE WHEN ${staff} THEN actor.role = 'Custodian' ELSE claim.claimant_id = actor.id END)
  `
  if (!row) return null

  const evidence = await readClaimEvidence(actorId, claimId)
  const detail = row as Omit<ClaimDetail, "evidence">
  return {
    ...detail,
    evidence,
    canApprove: detail.canApprove && !detail.reviewConflict && evidence !== null,
  }
}

export async function getHandoverTarget(actorId: string, claimId: string) {
  if (!isReportId(claimId)) return null
  const sql = getDatabase()
  const [row] = await sql`
    SELECT claim.id, claim.status, claimant.display_name AS "claimantName", found.title,
      found.hidden AS "foundHidden", found.status AS "foundStatus"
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
      | (Pick<ClaimSummary, "id" | "status" | "claimantName" | "title"> &
          Pick<ClaimDetail, "foundHidden" | "foundStatus">)
      | undefined) ?? null
  )
}

export async function getReviewCounts(actorId: string) {
  const sql = getDatabase()
  const [row] = await sql`
    SELECT
      (SELECT count(*)::int FROM equista.claims WHERE status = 'Pending') AS pending,
      (SELECT count(*)::int FROM equista.claims AS claim
        JOIN equista.reports AS found ON found.id = claim.found_report_id
        WHERE claim.status = 'Approved' AND NOT equista.claim_review_conflict(${actorId}, claim.id)
          AND found.status = 'Open' AND NOT found.hidden) AS approved,
      (SELECT count(*)::int FROM equista.reports WHERE hidden) AS hidden
    WHERE EXISTS (SELECT 1 FROM equista.profiles WHERE id = ${actorId} AND role = 'Custodian')
  `
  return (
    (row as
      { pending: number; approved: number; hidden: number } | undefined) ?? {
      pending: 0,
      approved: 0,
      hidden: 0,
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

export async function runSubmitClaim(input: {
  actorId: string
  id: string
  foundId: string
  lostId: string | null
  sourceId: string | null
  candidateId: string | null
  evidence: { ciphertext: Buffer; nonce: Buffer; keyVersion: number }
}) {
  const sql = getDatabase()
  const [row] = await sql`
    SELECT equista.submit_claim(${input.actorId}, ${input.id}, ${input.foundId}, ${input.lostId}, ${input.sourceId}, ${input.candidateId},
      decode(${input.evidence.ciphertext.toString("hex")}, 'hex'), decode(${input.evidence.nonce.toString("hex")}, 'hex'),
      ${input.evidence.keyVersion}) AS result
  `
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
