import { titled } from "@/lib/i18n/server"
import { ReportsScreen } from "@/components/workspace/report-list"
import { requireViewer } from "@/lib/auth/viewer"
import { listOwnedReports } from "@/lib/reports/repository"

export const generateMetadata = titled("nav.myReports")

export default async function Page() {
  const viewer = await requireViewer("/workspace/reports", "Reporter")
  return <ReportsScreen reports={await listOwnedReports(viewer.id)} />
}
