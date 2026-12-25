import { titled } from "@/lib/i18n/server"
import { ModerationScreen } from "@/components/workspace/staff"
import { selectedPage, workflowHref } from "@/components/workspace/workflow-list"
import { requireViewer } from "@/lib/auth/viewer"
import { listModeration } from "@/lib/staff/repository"

export const generateMetadata = titled("nav.moderation")

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{
    filter?: string | string[]
    page?: string | string[]
  }>
}) {
  const query = await searchParams
  const filter =
    query.filter === "all" || query.filter === "hidden" || query.filter === "visible" || query.filter === "closed"
      ? query.filter
      : null
  const page = selectedPage(query.page)
  const viewer = await requireViewer(
    workflowHref("/workspace/moderation", filter, page),
    "Custodian"
  )
  const { reports, hasMore } = await listModeration(viewer.id, filter, page)
  return (
    <ModerationScreen
      reports={reports}
      filter={filter}
      page={page}
      hasMore={hasMore}
    />
  )
}
