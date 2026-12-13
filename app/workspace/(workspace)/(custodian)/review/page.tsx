import { titled } from "@/lib/i18n/server"
import { claimStatusFilter, ClaimsScreen } from "@/components/workspace/claims"
import { selectedPage, workflowHref } from "@/components/workspace/workflow-list"
import { requireViewer } from "@/lib/auth/viewer"
import { listClaims } from "@/lib/claims/repository"

export const generateMetadata = titled("nav.reviewQueue")

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{
    filter?: string | string[]
    page?: string | string[]
  }>
}) {
  const query = await searchParams
  const status = claimStatusFilter(query.filter)
  const page = selectedPage(query.page)
  const viewer = await requireViewer(
    workflowHref("/workspace/review", status, page),
    "Custodian"
  )
  const { claims, hasMore } = await listClaims(viewer.id, "Custodian", {
    status,
    page,
  })
  return (
    <ClaimsScreen
      claims={claims}
      status={status}
      page={page}
      hasMore={hasMore}
      staff
    />
  )
}
