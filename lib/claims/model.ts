import type { Translator } from "@/lib/i18n/messages"
import type { ClaimStatus, HandoverOutcome } from "@/lib/workspace/model"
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

export type ClaimSummary = {
  id: string
  title: string
  status: ClaimStatus
  claimantName: string
  reviewConflict: boolean
  at: string
}

export type ClaimDetail = ClaimSummary & {
  found: SafeListing
  foundRevision: number
  lost: {
    id: string
    title: string
    revision: number
    status: string
    hidden: boolean
  } | null
  reason: string | null
  foundDetails: string | null
  claimantOwnsTag: boolean
  foundHidden: boolean
  foundStatus: string
  canApprove: boolean
  linkedLostVerified: boolean
  handovers: {
    id: string
    at: string
    outcome: HandoverOutcome
    note: string | null
  }[]
  evidence: string | null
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
