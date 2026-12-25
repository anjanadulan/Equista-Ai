import "server-only"

import { cache } from "react"
import { getReviewCounts, listClaims } from "@/lib/claims/repository"
import { listDeskItems, listDeskLocations } from "@/lib/desk/repository"
import { listMatchingJobsForReview } from "@/lib/matching/repository"
import { countUnreadInbox } from "@/lib/notifications/repository"
import { getRecentFoundListings, listOwnedReports } from "@/lib/reports/repository"
import { getAdminCounts, listAuditEvents } from "@/lib/staff/repository"

/** Shared by the sidebar badge and the custodian home, so one request reads it once. */
export const readReviewCounts = cache(getReviewCounts)

const HOME_REPORTS = 3
const FAILED_JOBS_SHOWN = 25

export async function readReporterHome(viewerId: string) {
  const [reports, approved, pending, unread, finds] = await Promise.all([
    listOwnedReports(viewerId),
    listClaims(viewerId, "Reporter", { status: "Approved", limit: 3 }),
    listClaims(viewerId, "Reporter", { status: "Pending", limit: 3 }),
    countUnreadInbox(viewerId),
    getRecentFoundListings(),
  ])
  const open = reports.filter(({ status }) => status === "Open")
  return {
    firstVisit: reports.length + approved.claims.length + pending.claims.length === 0,
    withMatches: open.filter(({ matchCount, hidden, claimStatus }) => matchCount > 0 && !hidden && !claimStatus),
    shown: open.slice(0, HOME_REPORTS),
    openCount: open.length,
    approved: approved.claims,
    pending: pending.claims,
    unread,
    finds,
  }
}

export type ReporterHome = Awaited<ReturnType<typeof readReporterHome>>

export async function readCustodianHome(viewerId: string) {
  const [counts, pending, approved, due] = await Promise.all([
    readReviewCounts(viewerId),
    listClaims(viewerId, "Custodian", { status: "Pending", limit: 5, oldestFirst: true }),
    listClaims(viewerId, "Custodian", { status: "Approved", limit: 4, oldestFirst: true }),
    listDeskItems(viewerId, "", null, "due"),
  ])
  return {
    counts: { ...counts, due: due.items.length },
    pending: pending.claims,
    approved: approved.claims,
  }
}

export type CustodianHome = Awaited<ReturnType<typeof readCustodianHome>>

export async function readAdministratorHome(viewerId: string) {
  const [counts, failed, locations, { events }] = await Promise.all([
    getAdminCounts(viewerId),
    listMatchingJobsForReview({ state: "failed", page: 1, pageSize: FAILED_JOBS_SHOWN }),
    listDeskLocations(viewerId),
    listAuditEvents(viewerId, 1, 5),
  ])
  return {
    counts: { ...counts, storage: locations.filter(({ active }) => active).length },
    failed: {
      count: Math.min(failed.length, FAILED_JOBS_SHOWN),
      more: failed.length > FAILED_JOBS_SHOWN,
    },
    events,
  }
}

export type AdministratorHome = Awaited<ReturnType<typeof readAdministratorHome>>
