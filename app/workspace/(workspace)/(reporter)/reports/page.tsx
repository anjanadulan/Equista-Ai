import { ReportsScreen } from "@/components/workspace/reports"
import { requireViewer } from "@/lib/auth/viewer"
import { listOwnedReports } from "@/lib/reports/repository"
import styles from "@/components/workspace/reporter-browsing.module.css"

export default async function Page() {
  const viewer = await requireViewer("/workspace/reports", "Reporter")
  return (
    <div className={styles.reportList}>
      <ReportsScreen reports={await listOwnedReports(viewer.id)} />
    </div>
  )
}
