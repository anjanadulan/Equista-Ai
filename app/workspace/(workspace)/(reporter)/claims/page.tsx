import { titled } from "@/lib/i18n/server"
import { claimStatusFilter, ClaimsScreen } from "@/components/workspace/claims"
import { readClaimItems } from "@/components/workspace/claims-data"
import { selectedPage, workflowHref } from "@/components/workspace/workflow-list"
import { requireViewer } from "@/lib/auth/viewer"
import { listClaims } from "@/lib/claims/repository"

export const generateMetadata = titled("nav.myClaims")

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
    workflowHref("/workspace/claims", status, page),
    "Reporter"
  )
  const { claims, hasMore } = await listClaims(viewer.id, "Reporter", {
    status,
    page,
  })
  const items = await readClaimItems(viewer.id, claims.map(({ id }) => id))
  return (
    <ClaimsScreen
      claims={claims}
      items={items}
      status={status}
      page={page}
      hasMore={hasMore}
    />
  )
}
