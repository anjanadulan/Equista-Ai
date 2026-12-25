import type { Translator } from "@/lib/i18n/messages"
import type { ClaimStatus, HandoverOutcome } from "@/lib/workspace/model"
import type {
  ClaimSignal,
  OwnershipAssessment,
  OwnershipBand,
  SubmittedAnswer,
} from "@/lib/ownership/model"
import type { SafeListing } from "@/lib/reports/model"

export const CLAIM_STATUSES = [
  "Pending",
  "Approved",
  "Rejected",
  "Withdrawn",
  "Handed over",
] as const
export const WORKFLOW_PAGE_SIZE = 24
export const CLAIM_TEXT_LIMIT = 1200

/**
 * Set only for a claim that rules approved. `open`: no custodian stands behind it yet.
 * `contested`: somebody else claims the item too, so a custodian has to choose. Staff only.
 * `confirmed`: a normal approval from then on. `closed`: taken back.
 */
export type InstantState = "open" | "contested" | "confirmed" | "closed"

export type ClaimSummary = {
  id: string
  title: string
  status: ClaimStatus
  claimantName: string
  /** This custodian may not decide it: their own claim or find, or they claim the same item. */
  reviewConflict: boolean
  at: string
  /** Staff only. Null for claimants, for claims without questions and for unreadable answers. */
  band: OwnershipBand | null
  instant: InstantState | null
}

/** A photo the viewer may open in full, in the shape ItemArt and ItemDetails accept. */
export type ClaimPhoto = { reportId: string; revision: number }

export type ClaimDetail = ClaimSummary & {
  found: SafeListing
  foundRevision: number
  lost: {
    id: string
    title: string
    revision: number
    status: string
    hidden: boolean
    /** It already had its present words before the found item was listed. */
    first: boolean
  } | null
  reason: string | null
  foundDetails: string | null
  claimantOwnsTag: boolean
  foundHidden: boolean
  foundStatus: string
  /** Storage place while staff hold the item. Null until it reaches the desk. */
  deskPlace: string | null
  canApprove: boolean
  linkedLostVerified: boolean
  handovers: {
    id: string
    at: string
    outcome: HandoverOutcome
    note: string | null
  }[]
  /** Null when it cannot be opened, empty when the claimant only answered questions. */
  evidence: string | null
  /** What the claimant answered, without any verdict. Empty when nothing was asked. */
  submittedAnswers: SubmittedAnswer[]
  /**
   * True when there are answers this viewer cannot read: the key is missing, or this custodian
   * once claimed the same item. Approval is then blocked.
   */
  answersUnavailable: boolean
  /** Staff only. `answers` is empty when the item had no questions; ignore `band` then. */
  assessment: OwnershipAssessment | null
  /** Staff only. */
  signals: ClaimSignal[]
  foundPhoto: ClaimPhoto | null
  lostPhoto: ClaimPhoto | null
}

export type ClaimSource = {
  foundId: string
  sourceId: string | null
  candidateId: string | null
}

export function claimHref({ foundId, sourceId, candidateId }: ClaimSource) {
  const query = new URLSearchParams({ item: foundId })
  if (sourceId && candidateId) {
    query.set("report", sourceId)
    query.set("candidate", candidateId)
  }
  return "/workspace/claims/new?" + query
}

export type WorkflowResult = {
  saved?: true
  error?: { message: string; fields?: Record<string, string> }
  /** Everything that was typed, returned with an error so the form can be filled in again. */
  values?: Record<string, string>
}

/** Text fields of a submitted form. Repeated fields are joined with line breaks. */
export function typedValues(data: FormData) {
  const values: Record<string, string> = {}
  for (const [key, value] of data)
    if (typeof value === "string" && !key.startsWith("$ACTION"))
      values[key] = key in values ? values[key] + "\n" + value : value
  return values
}

export function formText(data: FormData, key: string) {
  const value = data.get(key)
  return typeof value === "string" ? value.trim() : ""
}

export function unavailable(t: Translator["t"]): WorkflowResult {
  return {
    error: {
      message: t("errors.validation.thisActionIsUnavailableForYourAccount"),
    },
  }
}

export function invalidField(t: Translator["t"], key: string, message: string): WorkflowResult {
  return {
    error: {
      message: t("errors.validation.checkTheHighlightedFieldAndTryAgain"),
      fields: { [key]: message },
    },
  }
}
