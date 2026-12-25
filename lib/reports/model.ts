import type { ClaimStatus, ItemKind, ReportStatus } from "../workspace/model"
import type { MatchingState } from "../matching/model"

export type ReportField =
  | "id"
  | "revision"
  | "kind"
  | "title"
  | "summary"
  | "details"
  | "categoryId"
  | "zoneId"
  | "eventAt"
  | "photo"

export type ReportError = {
  message: string
  fields?: Partial<Record<ReportField, string>>
}

export type ReportResult =
  | { ok: true; id: string; alreadySaved?: boolean }
  | { ok: false; error: ReportError }

export type PhotoMode = "keep" | "remove" | "replace"

export type SearchParams = Record<string, string | string[] | undefined>

export type ListingFilters = {
  q: string
  kind: ItemKind | ""
  category: string
  zone: string
  page: number
  invalid: boolean
}

export type SafeListing = {
  id: string
  kind: ItemKind
  title: string
  summary: string
  categoryId: string
  categoryName: string
  zoneId: string
  zoneName: string
  eventDate: string
}

export type OwnedReportSummary = {
  id: string
  kind: ItemKind
  title: string
  status: ReportStatus
  hidden: boolean
  /** Hidden by our rules alone. Staff have not looked at it yet. */
  held: boolean
  categoryName: string
  zoneName: string
}

export type OwnedReportListItem = OwnedReportSummary & {
  revision: number
  summary: string
  eventAt: string
  createdAt: string
  categoryId: string
  hasPhoto: boolean
  matchingState: MatchingState | null
  matchCount: number
  /** The most advanced active claim on the item, or null. */
  claimStatus: Extract<ClaimStatus, "Pending" | "Approved"> | null
}

export type OwnedReport = OwnedReportSummary & {
  summary: string
  eventAt: string
  revision: number
  details: string
  categoryId: string
  zoneId: string
  /** Staff approved a claim on the item, so the report can no longer change. */
  locked: boolean
  /** A claim on the item is waiting for a staff decision. */
  claimPending: boolean
  hasPhoto: boolean
  photoMatchingApproved: boolean
  matchingState: MatchingState | null
}

export const MAX_PHOTO_BYTES = 4 * 1024 * 1024
export const PHOTO_TYPES = ["image/jpeg", "image/png", "image/webp"] as const
export const LISTING_PAGE_SIZE = 24
export const MAX_KEYWORD_LENGTH = 120
