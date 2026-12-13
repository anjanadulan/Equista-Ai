import { titled } from "@/lib/i18n/server"
import { StaffScreen } from "@/components/workspace/staff"
import { selectedPage, workflowHref } from "@/components/workspace/workflow-list"
import { requireViewer } from "@/lib/auth/viewer"
import { listStaffAccounts } from "@/lib/staff/repository"

export const generateMetadata = titled("nav.staffRoles")

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ page?: string | string[] }>
}) {
  const page = selectedPage((await searchParams).page)
  const viewer = await requireViewer(
    workflowHref("/workspace/admin/staff", null, page),
    "Administrator"
  )
  const { accounts, hasMore } = await listStaffAccounts(viewer.id, page)
  return (
    <StaffScreen
      accounts={accounts}
      currentId={viewer.id}
      page={page}
      hasMore={hasMore}
    />
  )
}
