import { ReportsScreen } from "@/components/workspace/reports"
import { requireViewer } from "@/lib/auth/viewer"
import { listOwnedReports } from "@/lib/reports/repository"

export default async function Page() {
  const viewer = await requireViewer("/workspace/reports", "Reporter")
  return <ReportsScreen reports={await listOwnedReports(viewer.id)} />
}
