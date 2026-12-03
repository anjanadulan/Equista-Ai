import type {
  Account,
  Candidate,
  Claim,
  ClaimView,
  DemoCommand,
  DemoGateway,
  DemoScenarioControls,
  ErrorCode,
  Listing,
  Notice,
  Report,
  ReportInput,
  RewardEntry,
  Role,
  Taxonomy,
  TaxonomyItem,
  Workspace,
  AuditEvent,
} from "../../../lib/workspace/model"

export const DEMO_PASSPHRASE = "equista-demo"
const STORAGE_KEY = "equista-wave-one-v1"

export class DemoError extends Error {
  constructor(
    publicCode: ErrorCode,
    message: string,
    fields: Record<string, string> = {}
  ) {
    super(message)
    this.code = publicCode
    this.fields = fields
  }

  readonly code: ErrorCode
  readonly fields: Record<string, string>
}

interface FixtureState {
  version: 1
  actorId: string | null
  accounts: Account[]
  reports: Report[]
  claims: Claim[]
  notices: Notice[]
  categories: TaxonomyItem[]
  zones: TaxonomyItem[]
  audit: AuditEvent[]
  rewards: RewardEntry[]
}

const personas: Account[] = [
  {
    id: "reporter",
    name: "Maya Perera",
    role: "Reporter",
    email: "maya@example.test",
  },
  {
    id: "finder",
    name: "Noah Silva",
    role: "Reporter",
    email: "noah@example.test",
  },
  {
    id: "custodian",
    name: "Anika Fernando",
    role: "Custodian",
    email: "anika@example.test",
  },
  {
    id: "admin",
    name: "Ravi Jayasinghe",
    role: "Administrator",
    email: "ravi@example.test",
  },
]

function seedReport(
  id: string,
  ownerId: string,
  kind: Report["kind"],
  title: string,
  summary: string,
  categoryId: string,
  zoneId: string,
  eventAt: string
): Report {
  return {
    id,
    ownerId,
    kind,
    title,
    summary,
    categoryId,
    zoneId,
    eventAt,
    details: "Sample private identifiers held for ownership review.",
    status: "Open",
    hidden: false,
  }
}

function makeSeed(empty = false): FixtureState {
  return {
    version: 1,
    actorId: null,
    accounts: structuredClone(personas),
    categories: [
      { id: "bottles", name: "Bottles", active: true },
      { id: "electronics", name: "Electronics", active: true },
      { id: "umbrellas", name: "Umbrellas", active: true },
      { id: "bags", name: "Bags", active: true },
      { id: "stationery", name: "Stationery", active: true },
    ],
    zones: [
      { id: "library", name: "Library", active: true },
      { id: "atrium", name: "Main Atrium", active: true },
      { id: "canteen", name: "Student Canteen", active: true },
      { id: "lab", name: "Computing Labs", active: true },
      { id: "garden", name: "Courtyard", active: true },
    ],
    reports: empty
      ? []
      : [
          seedReport(
            "found-bottle",
            "finder",
            "Found",
            "Blue water bottle",
            "Reusable blue bottle found near the library study tables.",
            "bottles",
            "library",
            "2026-11-24T12:20"
          ),
          seedReport(
            "found-headphones",
            "finder",
            "Found",
            "Lilac headphones",
            "Over-ear headphones found after a lab session.",
            "electronics",
            "lab",
            "2026-11-23T15:30"
          ),
          seedReport(
            "lost-umbrella",
            "reporter",
            "Lost",
            "Yellow folding umbrella",
            "Small folding umbrella left somewhere near the entrance.",
            "umbrellas",
            "atrium",
            "2026-11-22T16:00"
          ),
          seedReport(
            "found-umbrella",
            "finder",
            "Found",
            "Yellow folding umbrella",
            "A folded yellow umbrella was turned in at the entrance.",
            "umbrellas",
            "atrium",
            "2026-11-23T09:20"
          ),
          seedReport(
            "found-backpack",
            "finder",
            "Found",
            "Pink campus backpack",
            "Small pink backpack found by a bench.",
            "bags",
            "garden",
            "2026-11-22T08:40"
          ),
          seedReport(
            "lost-pouch",
            "reporter",
            "Lost",
            "Green pencil pouch",
            "A zipped pencil pouch last seen near the canteen.",
            "stationery",
            "canteen",
            "2026-11-21T12:30"
          ),
          {
            ...seedReport(
              "hidden-umbrella",
              "finder",
              "Found",
              "Black umbrella",
              "An umbrella delivered to the front desk.",
              "umbrellas",
              "atrium",
              "2026-11-20T12:30"
            ),
            hidden: true,
            moderationReason: "Listing needs a safer public description.",
          },
        ],
    claims: empty
      ? []
      : [
          {
            id: "claim-umbrella",
            foundId: "found-umbrella",
            lostId: "lost-umbrella",
            claimantId: "reporter",
            status: "Pending",
            at: "2026-11-24T09:20:00.000Z",
            evidence:
              "A narrow strip of blue tape is wrapped around the handle.",
            handovers: [],
          },
        ],
    notices: empty
      ? []
      : [
          {
            id: "match-lost-umbrella-found-umbrella",
            recipientId: "reporter",
            title: "A possible match is ready",
            message: "Review the suggested match for Yellow folding umbrella.",
            href: "/workspace/reports/lost-umbrella/matches/found-umbrella",
            at: "2026-11-23T09:20:00.000Z",
            read: false,
          },
        ],
    audit: empty
      ? []
      : [
          {
            id: "audit-seed",
            actor: "Anika Fernando",
            action: "Hid a listing",
            targetId: "hidden-umbrella",
            at: "2026-11-24T09:00:00.000Z",
          },
        ],
    rewards: [],
  }
}

function initialState(storage?: Storage): FixtureState {
  try {
    const stored = storage?.getItem(STORAGE_KEY)
    if (stored) {
      const state = JSON.parse(stored) as FixtureState
      const arrays = [
        state.accounts,
        state.reports,
        state.claims,
        state.notices,
        state.categories,
        state.zones,
        state.audit,
        state.rewards,
      ]
      if (state.version === 1 && arrays.every(Array.isArray)) return state
    }
  } catch {
    // Storage can be unavailable or hold a damaged snapshot.
  }
  return makeSeed()
}

function getAccount(state: FixtureState) {
  return state.accounts.find(({ id }) => id === state.actorId) ?? null
}

function requireRole(state: FixtureState, role: Role): Account {
  const actor = getAccount(state)
  if (!actor || actor.role !== role) {
    throw new DemoError(
      "forbidden",
      "Your demo account cannot perform this action."
    )
  }
  return actor
}

function findReport(state: FixtureState, id: string): Report {
  const report = state.reports.find((item) => item.id === id)
  if (!report) throw new DemoError("missing", "This report is unavailable.")
  return report
}

function findClaim(state: FixtureState, id: string): Claim {
  const claim = state.claims.find((item) => item.id === id)
  if (!claim) throw new DemoError("missing", "This claim is unavailable.")
  return claim
}

function isVisible(report: Report) {
  return report.status === "Open" && !report.hidden
}

function approvedClaim(state: FixtureState, reportId: string) {
  return state.claims.find(
    (claim) =>
      claim.status === "Approved" &&
      (claim.foundId === reportId || claim.lostId === reportId)
  )
}

function isRelatedToHandover(state: FixtureState, reportId: string) {
  return state.claims.some(
    (claim) => claim.status === "Handed over" && claim.foundId === reportId
  )
}

function safeListing(report: Report): Listing {
  const { id, kind, title, summary, categoryId, zoneId, eventAt } = report
  return { id, kind, title, summary, categoryId, zoneId, eventAt }
}

function keywords(text: string) {
  return new Set(text.toLowerCase().match(/[a-z0-9]{3,}/g) ?? [])
}

function candidatesFor(source: Report, reports: Report[]): Candidate[] {
  if (!isVisible(source)) return []
  const sourceWords = keywords(source.title)
  return reports
    .filter(
      (report) =>
        isVisible(report) &&
        report.kind !== source.kind &&
        report.categoryId === source.categoryId
    )
    .map((report) => {
      const sharedWords = [...keywords(report.title)].filter((word) =>
        sourceWords.has(word)
      )
      const nearby = report.zoneId === source.zoneId
      const timeDifference = Math.abs(
        Date.parse(report.eventAt) - Date.parse(source.eventAt)
      )
      const reasons = ["Same item category"]
      if (nearby) reasons.push("Same campus zone")
      if (sharedWords.length)
        reasons.push("Shared title words: " + sharedWords.join(", "))
      if (timeDifference <= 24 * 60 * 60 * 1000)
        reasons.push("Reported within a day")
      return {
        listing: safeListing(report),
        reasons,
        rank: sharedWords.length + (nearby ? 2 : 0),
        timeDifference,
      }
    })
    .sort(
      (a, b) =>
        b.rank - a.rank ||
        a.timeDifference - b.timeDifference ||
        a.listing.id.localeCompare(b.listing.id)
    )
    .slice(0, 5)
    .map(({ listing, reasons }) => ({ sourceId: source.id, listing, reasons }))
}

function canApproveClaim(state: FixtureState, claim: Claim) {
  const found = findReport(state, claim.foundId)
  const lost = claim.lostId ? findReport(state, claim.lostId) : undefined
  return (
    claim.status === "Pending" &&
    isVisible(found) &&
    !approvedClaim(state, found.id) &&
    (!lost ||
      (isVisible(lost) &&
        !approvedClaim(state, lost.id) &&
        lost.categoryId === found.categoryId)) &&
    !isRelatedToHandover(state, found.id)
  )
}

function claimView(state: FixtureState, claim: Claim): ClaimView {
  return {
    ...claim,
    found: safeListing(findReport(state, claim.foundId)),
    lost: claim.lostId
      ? safeListing(findReport(state, claim.lostId))
      : undefined,
    claimantName:
      state.accounts.find(({ id }) => id === claim.claimantId)?.name ??
      "Demo reporter",
    canApprove: canApproveClaim(state, claim),
  }
}

function workspaceFor(state: FixtureState): Workspace {
  const account = getAccount(state)
  const isReporter = account?.role === "Reporter"
  const isCustodian = account?.role === "Custodian"
  const isAdmin = account?.role === "Administrator"
  const reports = state.reports
    .filter(
      (report) => isCustodian || (isReporter && report.ownerId === account.id)
    )
    .map((report) => ({
      ...report,
      locked: Boolean(approvedClaim(state, report.id)),
    }))
  const history = isReporter
    ? state.rewards.filter((entry) => entry.accountId === account.id)
    : []
  const badges = []
  if (history.length >= 1) badges.push("First Return")
  if (history.length >= 3) badges.push("Campus Helper")
  return structuredClone({
    account,
    personas: state.accounts.filter(({ id }) =>
      personas.some((persona) => persona.id === id)
    ),
    reports,
    listings: isReporter
      ? state.reports.filter(isVisible).map(safeListing)
      : [],
    candidates: isReporter
      ? reports.flatMap((report) => candidatesFor(report, state.reports))
      : [],
    inbox: isReporter
      ? state.notices.filter((notice) => notice.recipientId === account.id)
      : [],
    claims: state.claims
      .filter(
        (claim) =>
          isCustodian || (isReporter && claim.claimantId === account.id)
      )
      .map((claim) => claimView(state, claim)),
    categories: state.categories,
    zones: state.zones,
    staff: isAdmin ? state.accounts : [],
    audit: isAdmin ? state.audit : [],
    rewards: {
      points: history.reduce((total, entry) => total + entry.points, 0),
      badges,
      history,
    },
  })
}

function audit(
  state: FixtureState,
  actor: Account,
  action: string,
  targetId: string
) {
  state.audit.unshift({
    id: crypto.randomUUID(),
    actor: actor.name,
    action,
    targetId,
    at: new Date().toISOString(),
  })
}

function notify(
  state: FixtureState,
  recipientId: string,
  title: string,
  message: string,
  href: string,
  id = crypto.randomUUID() as string
) {
  if (state.notices.some((notice) => notice.id === id)) return
  state.notices.unshift({
    id,
    recipientId,
    title,
    message,
    href,
    at: new Date().toISOString(),
    read: false,
  })
}

function addMatchNotices(state: FixtureState, changed: Report) {
  if (!isVisible(changed)) return
  for (const source of state.reports) {
    for (const candidate of candidatesFor(source, state.reports)) {
      if (source.id !== changed.id && candidate.listing.id !== changed.id)
        continue
      notify(
        state,
        source.ownerId,
        "A possible match is ready",
        "Review the suggested match for " + source.title + ".",
        "/workspace/reports/" + source.id + "/matches/" + candidate.listing.id,
        "match-" + source.id + "-" + candidate.listing.id
      )
    }
  }
}

function required(value: string, message: string, field: string) {
  const trimmed = value.trim()
  if (!trimmed) throw new DemoError("invalid", message, { [field]: message })
  return trimmed
}

function validateDate(at: string) {
  if (!/^\d{4}-\d\d-\d\dT\d\d:\d\d$/.test(at)) return false
  const utcDate = new Date(at + "Z")
  return (
    Number.isFinite(utcDate.getTime()) &&
    utcDate.toISOString().slice(0, 16) === at &&
    Date.parse(at) <= Date.now()
  )
}

function isAssignable(items: TaxonomyItem[], id: string, previous?: string) {
  return items.some(
    (item) => item.id === id && (item.active || id === previous)
  )
}

function saveReport(
  state: FixtureState,
  actor: Account,
  input: ReportInput,
  id?: string
) {
  const previous = id ? findReport(state, id) : undefined
  if (previous && previous.ownerId !== actor.id)
    throw new DemoError(
      "forbidden",
      "Only the report owner can edit this report."
    )
  if (
    previous &&
    (previous.status !== "Open" || approvedClaim(state, previous.id))
  ) {
    throw new DemoError("conflict", "This report is no longer editable.")
  }
  const fields: Record<string, string> = {}
  if (input.kind !== "Lost" && input.kind !== "Found")
    fields.kind = "Choose Lost or Found."
  if (previous && input.kind !== previous.kind)
    fields.kind = "Report type is fixed once published."
  if (!input.title.trim() || input.title.length > 90)
    fields.title = "Enter an item name up to 90 characters."
  if (!input.summary.trim() || input.summary.length > 240)
    fields.summary = "Enter a public summary up to 240 characters."
  if (input.details.length > 1200)
    fields.details = "Use up to 1,200 characters for private details."
  if (!isAssignable(state.categories, input.categoryId, previous?.categoryId))
    fields.categoryId = "Choose an active category."
  if (!isAssignable(state.zones, input.zoneId, previous?.zoneId))
    fields.zoneId = "Choose an active campus zone."
  if (!validateDate(input.eventAt))
    fields.eventAt = "Enter a valid date and time in the past."
  if (Object.keys(fields).length)
    throw new DemoError("invalid", "Check the highlighted fields.", fields)

  const report: Report = {
    id: previous?.id ?? crypto.randomUUID(),
    ownerId: actor.id,
    kind: input.kind,
    title: input.title.trim(),
    summary: input.summary.trim(),
    details: input.details.trim(),
    categoryId: input.categoryId,
    zoneId: input.zoneId,
    eventAt: input.eventAt,
    photoName: input.photoName,
    status: "Open",
    hidden: previous?.hidden ?? false,
    moderationReason: previous?.moderationReason,
  }
  if (previous) state.reports[state.reports.indexOf(previous)] = report
  else state.reports.unshift(report)
  addMatchNotices(state, report)
  return report.id
}

function startClaim(
  state: FixtureState,
  actor: Account,
  command: Extract<DemoCommand, { type: "submit-claim" }>
) {
  const found = findReport(state, command.foundId)
  if (found.ownerId === actor.id)
    throw new DemoError(
      "forbidden",
      "You cannot claim an item you reported as found."
    )
  if (
    found.kind !== "Found" ||
    !isVisible(found) ||
    approvedClaim(state, found.id)
  ) {
    throw new DemoError("conflict", "This item is unavailable for a new claim.")
  }
  if (
    state.claims.some(
      (claim) =>
        claim.foundId === found.id &&
        claim.claimantId === actor.id &&
        claim.status === "Pending"
    )
  ) {
    throw new DemoError(
      "conflict",
      "You already have a pending claim for this item."
    )
  }
  if (command.lostId) {
    const lost = findReport(state, command.lostId)
    if (lost.ownerId !== actor.id)
      throw new DemoError(
        "forbidden",
        "You can only link your own lost report."
      )
    if (
      lost.kind !== "Lost" ||
      !isVisible(lost) ||
      lost.categoryId !== found.categoryId ||
      approvedClaim(state, lost.id)
    ) {
      throw new DemoError("invalid", "Choose an eligible lost report.", {
        lostId: "Choose an open, visible lost report in the same category.",
      })
    }
  }
  const evidence = required(
    command.evidence,
    "Enter a private identifying detail.",
    "evidence"
  )
  if (evidence.length > 1200)
    throw new DemoError("invalid", "Evidence is too long.", {
      evidence: "Use up to 1,200 characters.",
    })
  const id = crypto.randomUUID()
  state.claims.unshift({
    id,
    foundId: found.id,
    lostId: command.lostId,
    claimantId: actor.id,
    evidence,
    status: "Pending",
    at: new Date().toISOString(),
    handovers: [],
  })
  audit(state, actor, "Submitted a claim", id)
  return id
}

function decideClaim(
  state: FixtureState,
  actor: Account,
  command: Extract<DemoCommand, { type: "decide" }>
) {
  const claim = findClaim(state, command.id)
  if (command.decision === "Approved" && !canApproveClaim(state, claim)) {
    throw new DemoError(
      "conflict",
      "This claim cannot be approved. Check the reports and competing claims."
    )
  }
  if (
    command.decision === "Rejected" &&
    claim.status !== "Pending" &&
    claim.status !== "Approved"
  ) {
    throw new DemoError("conflict", "This claim no longer accepts decisions.")
  }
  const reversed = claim.status === "Approved"
  claim.reason = required(command.reason, "Enter a decision reason.", "reason")
  claim.status = command.decision
  audit(
    state,
    actor,
    reversed ? "Reversed a claim approval" : command.decision + " a claim",
    claim.id
  )
  notify(
    state,
    claim.claimantId,
    "Claim " + command.decision.toLowerCase(),
    "Open your claim to review the update.",
    "/workspace/claims/" + claim.id
  )
}

function markHandover(
  state: FixtureState,
  actor: Account,
  command: Extract<DemoCommand, { type: "handover" }>
) {
  const claim = findClaim(state, command.id)
  if (
    claim.status !== "Approved" ||
    isRelatedToHandover(state, claim.foundId)
  ) {
    throw new DemoError(
      "conflict",
      "Only an approved claim can be handed over once."
    )
  }
  if (!validateDate(command.at)) {
    throw new DemoError("invalid", "Check the handover date.", {
      at: "Enter a valid date and time in the past.",
    })
  }
  const note =
    command.outcome === "Incomplete"
      ? required(
          command.note,
          "Add a reason for the incomplete handover.",
          "note"
        )
      : command.note.trim()
  claim.handovers.unshift({ at: command.at, outcome: command.outcome, note })
  audit(
    state,
    actor,
    "Recorded a handover as " + command.outcome.toLowerCase(),
    claim.id
  )
  if (command.outcome === "Incomplete") return

  const found = findReport(state, claim.foundId)
  claim.status = "Handed over"
  found.status = "Closed"
  if (claim.lostId) findReport(state, claim.lostId).status = "Closed"
  notify(
    state,
    claim.claimantId,
    "Handover complete",
    "The custodian recorded the return of " + found.title + ".",
    "/workspace/claims/" + claim.id
  )
  for (const other of state.claims) {
    if (other.id === claim.id || other.status !== "Pending") continue
    if (
      other.foundId !== found.id &&
      (!claim.lostId || other.lostId !== claim.lostId)
    )
      continue
    other.status = "Rejected"
    other.reason =
      "A verified handover closed one of the reports on this claim."
    audit(state, actor, "Resolved a competing claim", other.id)
    notify(
      state,
      other.claimantId,
      "Claim closed",
      other.reason,
      "/workspace/claims/" + other.id
    )
  }
  if (!state.rewards.some((entry) => entry.reportId === found.id)) {
    state.rewards.unshift({
      reportId: found.id,
      accountId: found.ownerId,
      title: found.title,
      at: command.at,
      points: 100,
    })
    notify(
      state,
      found.ownerId,
      "You earned 100 points",
      found.title + " was returned to its owner.",
      "/workspace/rewards"
    )
  }
}

function updateTaxonomy(
  state: FixtureState,
  actor: Account,
  taxonomy: Taxonomy,
  name: string,
  id?: string
) {
  const items = state[taxonomy]
  const cleanName = required(name, "Enter a name.", "name")
  if (cleanName.length > 45)
    throw new DemoError("invalid", "Name is too long.", {
      name: "Use up to 45 characters.",
    })
  if (
    items.some(
      (item) =>
        item.id !== id && item.name.toLowerCase() === cleanName.toLowerCase()
    )
  ) {
    throw new DemoError("conflict", "That name already exists.", {
      name: "Enter a different name.",
    })
  }
  const label = taxonomy === "categories" ? "category" : "campus zone"
  if (id) {
    const item = items.find((entry) => entry.id === id)
    if (!item) throw new DemoError("missing", "That option is unavailable.")
    item.name = cleanName
    audit(state, actor, "Renamed a " + label, item.id)
    return item.id
  }
  const item = { id: crypto.randomUUID(), name: cleanName, active: true }
  items.push(item)
  audit(state, actor, "Added a " + label, item.id)
  return item.id
}

function executeCommand(
  state: FixtureState,
  command: DemoCommand
): string | undefined {
  switch (command.type) {
    case "persona": {
      if (!personas.some(({ id }) => id === command.id))
        throw new DemoError("missing", "This demo persona is unavailable.")
      state.actorId = command.id
      return
    }
    case "sign-in":
    case "register": {
      const email = command.email.trim().toLowerCase()
      const existing = state.accounts.find((account) => account.email === email)
      const fields: Record<string, string> = {}
      if (!/^[^\s@]+@[^\s@]+\.test$/.test(email))
        fields.email = "Use a sample email ending in .test."
      if (command.passphrase !== DEMO_PASSPHRASE)
        fields.passphrase = "Enter the displayed demo passphrase."
      if (command.type === "register") {
        if (!command.name.trim() || command.name.length > 80)
          fields.name = "Enter a name up to 80 characters."
        if (existing) fields.email = "That sample email already has an account."
      } else if (!existing && !fields.email)
        fields.email = "This sample account does not exist."
      if (Object.keys(fields).length)
        throw new DemoError("invalid", "Check the highlighted fields.", fields)
      if (command.type === "register") {
        const id = crypto.randomUUID()
        state.accounts.push({
          id,
          name: command.name.trim(),
          email,
          role: "Reporter",
        })
        state.actorId = id
      } else {
        state.actorId = existing?.id ?? null
      }
      return
    }
    case "sign-out":
      state.actorId = null
      return
    case "save-report":
      return saveReport(
        state,
        requireRole(state, "Reporter"),
        command.input,
        command.id
      )
    case "close-report": {
      const actor = requireRole(state, "Reporter")
      const report = findReport(state, command.id)
      if (report.ownerId !== actor.id)
        throw new DemoError(
          "forbidden",
          "Only the report owner can change its status."
        )
      if (report.status !== "Open" || approvedClaim(state, report.id))
        throw new DemoError(
          "conflict",
          "This report cannot be closed or cancelled."
        )
      report.status = command.status
      audit(state, actor, command.status + " a report", report.id)
      return report.id
    }
    case "read-inbox": {
      const actor = requireRole(state, "Reporter")
      const notice = state.notices.find(
        ({ id, recipientId }) => id === command.id && recipientId === actor.id
      )
      if (!notice)
        throw new DemoError("missing", "This notification is unavailable.")
      notice.read = true
      return notice.id
    }
    case "submit-claim":
      return startClaim(state, requireRole(state, "Reporter"), command)
    case "withdraw": {
      const actor = requireRole(state, "Reporter")
      const claim = findClaim(state, command.id)
      if (claim.claimantId !== actor.id)
        throw new DemoError(
          "forbidden",
          "Only the claimant can withdraw this claim."
        )
      if (claim.status !== "Pending")
        throw new DemoError("conflict", "Only pending claims can be withdrawn.")
      claim.status = "Withdrawn"
      audit(state, actor, "Withdrew a claim", claim.id)
      return claim.id
    }
    case "decide":
      decideClaim(state, requireRole(state, "Custodian"), command)
      return command.id
    case "handover":
      markHandover(state, requireRole(state, "Custodian"), command)
      return command.id
    case "moderate": {
      const actor = requireRole(state, "Custodian")
      const report = findReport(state, command.id)
      if (report.hidden === command.hidden)
        throw new DemoError(
          "conflict",
          "The listing already has that visibility."
        )
      report.moderationReason = required(
        command.reason,
        "Enter a moderation reason.",
        "reason"
      )
      report.hidden = command.hidden
      if (!report.hidden) addMatchNotices(state, report)
      audit(
        state,
        actor,
        command.hidden ? "Hid a listing" : "Restored a listing",
        report.id
      )
      return report.id
    }
    case "assign-role": {
      const actor = requireRole(state, "Administrator")
      const account = state.accounts.find(({ id }) => id === command.id)
      if (!account)
        throw new DemoError("missing", "This account is unavailable.")
      if (account.id === actor.id)
        throw new DemoError(
          "conflict",
          "Use another administrator to change your own role."
        )
      if (account.role !== command.role) {
        account.role = command.role
        audit(
          state,
          actor,
          "Assigned the " + command.role + " role",
          account.id
        )
      }
      return account.id
    }
    case "save-taxonomy":
      return updateTaxonomy(
        state,
        requireRole(state, "Administrator"),
        command.taxonomy,
        command.name,
        command.id
      )
    case "retire-taxonomy": {
      const actor = requireRole(state, "Administrator")
      const item = state[command.taxonomy].find(({ id }) => id === command.id)
      if (!item) throw new DemoError("missing", "That option is unavailable.")
      if (item.active) {
        item.active = false
        audit(
          state,
          actor,
          command.taxonomy === "categories"
            ? "Retired a category"
            : "Retired a campus zone",
          item.id
        )
      }
      return item.id
    }
  }
}

export function createFixtureGateway(
  storage?: Storage,
  delay = 220,
  actor?: Account
): DemoGateway & DemoScenarioControls {
  function makeActorPreview(empty = false) {
    const preview = makeSeed(empty)
    if (!actor) return preview

    const persona = preview.accounts.find(({ role }) => role === actor.role)
    if (!persona) throw new DemoError("forbidden", "This role has no sample workspace.")
    preview.actorId = persona.id
    persona.name = actor.name
    persona.email = actor.email
    return preview
  }

  let state = actor ? makeActorPreview() : initialState(storage)
  let failNext = false
  let slowNext = false
  let generation = 0

  function persist() {
    if (actor) return
    try {
      storage?.setItem(STORAGE_KEY, JSON.stringify(state))
    } catch {
      // Keep the current demo usable if the browser blocks session storage.
    }
  }

  async function simulate() {
    const shouldFail = failNext
    const requestDelay = slowNext ? 1800 : delay
    failNext = false
    slowNext = false
    if (requestDelay)
      await new Promise<void>((resolve) => setTimeout(resolve, requestDelay))
    if (shouldFail)
      throw new DemoError("failed", "The simulated request failed. Try again.")
  }

  return {
    async getWorkspace() {
      await simulate()
      return workspaceFor(state)
    },
    async execute(command) {
      if (actor && ["persona", "register", "sign-in", "sign-out"].includes(command.type)) {
        throw new DemoError("forbidden", "Manage your session through your account.")
      }
      const { actorId } = state
      const startedIn = generation
      await simulate()
      if (state.actorId !== actorId || startedIn !== generation) {
        throw new DemoError(
          "conflict",
          "The demo session changed. Try again from the current workspace."
        )
      }
      const updated = structuredClone(state)
      const id = executeCommand(updated, command)
      if (updated.actorId !== actorId) generation++
      state = updated
      persist()
      return { id, workspace: workspaceFor(state) }
    },
    failNextRequest() {
      failNext = true
    },
    showLoading() {
      slowNext = true
    },
    reset(empty = false) {
      const actorId = state.actorId
      state = makeActorPreview(empty)
      if (state.accounts.some(({ id }) => id === actorId))
        state.actorId = actorId
      failNext = false
      slowNext = false
      generation++
      persist()
      return workspaceFor(state)
    },
  }
}
