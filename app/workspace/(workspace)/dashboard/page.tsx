import { titled } from "@/lib/i18n/server"
import { StaffDashboard } from "@/components/workspace/dashboard"
import { ReporterDashboard } from "@/components/workspace/reporter-dashboard"
import { requireViewer } from "@/lib/auth/viewer"
import { getReviewCounts, listClaims } from "@/lib/claims/repository"
import {
  countOpenOwnedReports,
  getRecentFoundListings,
} from "@/lib/reports/repository"
import { getAdminCounts, listAuditEvents } from "@/lib/staff/repository"

export const generateMetadata = titled("nav.dashboard")

export default async function Page() {
  const viewer = await requireViewer("/workspace/dashboard")
  if (viewer.role === "Custodian") {
    const [counts, { claims }] = await Promise.all([
      getReviewCounts(viewer.id),
      listClaims(viewer.id, "Custodian", { limit: 4 }),
    ])
    return (
      <StaffDashboard
        data={{ role: viewer.role, name: viewer.name, counts, claims }}
      />
    )
  }
  if (viewer.role === "Administrator") {
    const [counts, { events }] = await Promise.all([
      getAdminCounts(viewer.id),
      listAuditEvents(viewer.id, 1, 4),
    ])
    return (
      <StaffDashboard
        data={{ role: viewer.role, name: viewer.name, counts, events }}
      />
    )
  }

  const [openCount, gallery] = await Promise.all([
    countOpenOwnedReports(viewer.id),
    getRecentFoundListings(),
  ])
  return (
    <ReporterDashboard
      name={viewer.name}
      openCount={openCount}
      gallery={gallery}
    />
  )
}
