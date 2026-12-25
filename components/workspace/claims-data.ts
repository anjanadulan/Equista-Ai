import "server-only"

import { getDatabase } from "@/lib/db"
import { openAnswersOrNull } from "@/lib/ownership/repository"
import type { ClaimPhoto } from "@/lib/claims/model"
import type { OwnershipBand } from "@/lib/ownership/model"
import type { SafeListing } from "@/lib/reports/model"
import type { ClaimStatus } from "@/lib/workspace/model"

export type ItemPhoto = ClaimPhoto & { variant: "clear" | "preview" }

/** The found item of a claim, for its thumbnail in a list. */
export type ClaimItem = {
  id: string
  item: SafeListing
  /** Only a photo this person may see clearly, and only while the claim is being worked on. */
  photo: ClaimPhoto | null
  /** Other people whose claim on this item is still open. Always 0 for a claimant. */
  rivals: number
}

export type RivalClaim = {
  id: string
  status: ClaimStatus
  claimantName: string
  at: string
  band: OwnershipBand | null
}

export type HandoverCodeState = "ready" | "locked" | "expired"


/** What a claim list shows besides the claim itself. */
export async function readClaimItems(
  actorId: string,
  claimIds: string[]
): Promise<Map<string, ClaimItem>> {
  if (claimIds.length === 0) return new Map()
  const sql = getDatabase()
  const rows = await sql`
    SELECT claim.id,
      jsonb_build_object('id', found.id, 'kind', found.kind, 'title', wording.title,
        'summary', wording.summary, 'categoryId', found.category_id, 'categoryName', found.category_name,
        'zoneId', found.zone_id, 'zoneName', found.zone_name,
        'eventDate', (found.event_at AT TIME ZONE 'Asia/Colombo')::date) AS item,
      CASE WHEN claim.status IN ('Pending', 'Approved') THEN (
        SELECT jsonb_build_object('reportId', found.id, 'revision', found.revision)
        FROM equista.report_photo_access(actor.id, found.id, found.revision) AS photo
        WHERE photo.variant = 'clear'
      ) END AS photo,
      CASE WHEN equista.may_review_ownership(actor.id, claim.id) THEN (
        SELECT count(*)::int FROM equista.claims AS rival
        WHERE rival.found_report_id = claim.found_report_id AND rival.claimant_id <> claim.claimant_id
          AND rival.status IN ('Pending', 'Approved')
      ) ELSE 0 END AS rivals
    FROM equista.claims AS claim
    JOIN equista.profiles AS actor ON actor.id = ${actorId} AND actor.deleted_at IS NULL
    JOIN equista.current_reports AS found ON found.id = claim.found_report_id
    CROSS JOIN LATERAL equista.claim_item_text(claim.id, actor.role = 'Custodian') AS wording
    WHERE claim.id = ANY(${claimIds}::uuid[])
      AND (actor.role = 'Custodian' OR claim.claimant_id = actor.id)
  `
  return new Map((rows as ClaimItem[]).map((row) => [row.id, row]))
}

/**
 * Every claim another person made on the same item, for the custodian reviewing this one.
 * Empty for everyone else, because the names and evidence belong to other people.
 */
export async function readRivalClaims(
  actorId: string,
  claimId: string
): Promise<RivalClaim[]> {
  const sql = getDatabase()
  const rows = await sql`
    SELECT rival.id, rival.status, person.display_name AS "claimantName", rival.created_at AS at,
      encode(answers.ciphertext, 'hex') AS ciphertext, encode(answers.nonce, 'hex') AS nonce,
      answers.key_version AS "keyVersion"
    FROM equista.claims AS claim
    JOIN equista.claims AS rival ON rival.found_report_id = claim.found_report_id
      AND rival.claimant_id <> claim.claimant_id
    JOIN equista.profiles AS person ON person.id = rival.claimant_id
    LEFT JOIN LATERAL equista.read_claim_answers(${actorId}, rival.id) AS answers
      ON answers.question_count > 0
    WHERE claim.id = ${claimId} AND equista.may_review_ownership(${actorId}, claim.id)
    ORDER BY rival.status NOT IN ('Pending', 'Approved'), rival.created_at DESC, rival.id
    LIMIT 12
  `
  return rows.map(({ ciphertext, nonce, keyVersion, ...claim }) => ({
    ...claim,
    band: ciphertext
      ? (openAnswersOrNull(claim.id, { ciphertext, nonce, keyVersion })?.assessment.band ?? null)
      : null,
  })) as RivalClaim[]
}

/** The current photo of a report and how clearly this person may see it. */
export async function readItemPhoto(viewerId: string, reportId: string) {
  const sql = getDatabase()
  const [row] = await sql`
    SELECT report.id AS "reportId", report.current_revision AS revision, photo.variant
    FROM equista.reports AS report
    CROSS JOIN LATERAL equista.report_photo_access(${viewerId}, report.id, report.current_revision) AS photo
    WHERE report.id = ${reportId}
  `
  return (row as ItemPhoto | undefined) ?? null
}

/** When staff decided on a claim, oldest first. For its claimant and for custodians. */
export async function readClaimDecisions(actorId: string, claimId: string) {
  const sql = getDatabase()
  const rows = await sql`
    SELECT event.outcome->>'to' AS status, event.occurred_at AS at
    FROM equista.audit_events AS event
    JOIN equista.claims AS claim ON claim.id = event.subject_id
    JOIN equista.profiles AS actor ON actor.id = ${actorId}
    WHERE event.subject_type = 'claim' AND event.subject_id = ${claimId}
      AND event.action = 'claim_status_changed'
      AND (claim.claimant_id = actor.id OR actor.role = 'Custodian')
    ORDER BY event.occurred_at, event.id
  `
  return rows as { status: ClaimStatus; at: string }[]
}

/** Whether a PIN can be typed in now. Never returns anything about the PIN itself. */
export async function readHandoverCodeState(actorId: string, claimId: string) {
  const sql = getDatabase()
  const [row] = await sql`
    SELECT CASE WHEN code.claim_id IS NULL OR code.expires_at <= now() THEN 'expired'
      WHEN code.attempts >= 5 THEN 'locked' ELSE 'ready' END AS state
    FROM equista.claims AS claim
    LEFT JOIN equista.handover_codes AS code ON code.claim_id = claim.id
    WHERE claim.id = ${claimId}
      AND EXISTS (SELECT 1 FROM equista.profiles WHERE id = ${actorId} AND role = 'Custodian')
  `
  return (row?.state as HandoverCodeState | undefined) ?? "expired"
}
