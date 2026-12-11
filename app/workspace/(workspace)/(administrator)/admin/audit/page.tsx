import { AuditScreen } from "@/components/workspace/staff"
import { selectedPage, workflowHref } from "@/components/workspace/workflow-list"
import { requireViewer } from "@/lib/auth/viewer"
import { listAuditEvents } from "@/lib/staff/repository"

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ page?: string | string[] }>
}) {
  const page = selectedPage((await searchParams).page)
  const viewer = await requireViewer(
    workflowHref("/workspace/admin/audit", null, page),
    "Administrator"
  )
  const { events, hasMore } = await listAuditEvents(viewer.id, page)
  return <AuditScreen events={events} page={page} hasMore={hasMore} />
}
