export type Role = "Reporter" | "Custodian" | "Administrator"
export type ItemKind = "Lost" | "Found"
export type ReportStatus = "Open" | "Closed" | "Cancelled"
export type ClaimStatus =
  "Pending" | "Approved" | "Rejected" | "Withdrawn" | "Handed over"
export type HandoverOutcome = "Completed" | "Incomplete"
export type Taxonomy = "categories" | "zones"
export type ErrorCode =
  "invalid" | "forbidden" | "missing" | "conflict" | "failed"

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
}

export interface ReportInput {
  kind: ItemKind
  title: string
  summary: string
  details: string
  categoryId: string
  zoneId: string
  eventAt: string
  photoName?: string
}

export interface Report extends ReportInput {
  id: string
  ownerId: string
  status: ReportStatus
  hidden: boolean
  moderationReason?: string
  locked?: boolean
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

export interface Candidate {
  sourceId: string
  listing: Listing
  reasons: string[]
}

export interface Notice {
  id: string
  recipientId: string
  title: string
  message: string
  href: string
  at: string
  read: boolean
}

export interface Handover {
  at: string
  outcome: HandoverOutcome
  note: string
}

export interface Claim {
  id: string
  foundId: string
  lostId?: string
  claimantId: string
  evidence: string
  at: string
  status: ClaimStatus
  reason?: string
  handovers: Handover[]
}

export interface ClaimView extends Claim {
  found: Listing
  lost?: Listing
  claimantName: string
  canApprove: boolean
}

export interface AuditEvent {
  id: string
  actor: string
  action: string
  targetId: string
  at: string
}

export interface RewardEntry {
  reportId: string
  accountId: string
  title: string
  at: string
  points: number
}

export interface Workspace {
  account: Account | null
  personas: Account[]
  reports: Report[]
  listings: Listing[]
  candidates: Candidate[]
  inbox: Notice[]
  claims: ClaimView[]
  categories: TaxonomyItem[]
  zones: TaxonomyItem[]
  staff: Account[]
  audit: AuditEvent[]
  rewards: { points: number; badges: string[]; history: RewardEntry[] }
}

export type DemoCommand =
  | { type: "persona"; id: string }
  | { type: "sign-in"; email: string; passphrase: string }
  | { type: "register"; name: string; email: string; passphrase: string }
  | { type: "sign-out" }
  | { type: "save-report"; id?: string; input: ReportInput }
  | { type: "close-report"; id: string; status: "Closed" | "Cancelled" }
  | { type: "read-inbox"; id: string }
  | { type: "submit-claim"; foundId: string; lostId?: string; evidence: string }
  | { type: "withdraw"; id: string }
  | {
      type: "decide"
      id: string
      decision: "Approved" | "Rejected"
      reason: string
    }
  | {
      type: "handover"
      id: string
      at: string
      outcome: HandoverOutcome
      note: string
    }
  | { type: "moderate"; id: string; hidden: boolean; reason: string }
  | { type: "assign-role"; id: string; role: Role }
  | { type: "save-taxonomy"; taxonomy: Taxonomy; id?: string; name: string }
  | { type: "retire-taxonomy"; taxonomy: Taxonomy; id: string }

export interface DemoResult {
  id?: string
  workspace: Workspace
}

export interface DemoGateway {
  getWorkspace(): Promise<Workspace>
  execute(command: DemoCommand): Promise<DemoResult>
}

export interface DemoScenarioControls {
  failNextRequest(): void
  showLoading(): void
  reset(empty?: boolean): Workspace
}
