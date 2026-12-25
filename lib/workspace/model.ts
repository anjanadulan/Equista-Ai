export type Role = "Reporter" | "Custodian" | "Administrator"
export type ItemKind = "Lost" | "Found"
export type ReportStatus = "Open" | "Closed" | "Cancelled"
export type ClaimStatus =
  "Pending" | "Approved" | "Rejected" | "Withdrawn" | "Handed over"
export type HandoverOutcome = "Completed" | "Incomplete"
export type Taxonomy = "categories" | "zones"

export interface Account {
  id: string
  name: string
  email: string
  role: Role
}

export interface TaxonomyItem {
  id: string
  name: string
  active: boolean
  /** Whether clear claims are approved at once. Only read for categories, by administrators. */
  instant?: boolean
}

export interface Listing {
  id: string
  kind: ItemKind
  title: string
  summary: string
  categoryId: string
  zoneId: string
  eventAt: string
}
