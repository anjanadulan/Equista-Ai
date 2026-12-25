import { titled } from "@/lib/i18n/server"
import { AdministratorDashboard, CustodianDashboard } from "@/components/workspace/dashboard"
import { ReporterDashboard } from "@/components/workspace/reporter-dashboard"
import { requireViewer } from "@/lib/auth/viewer"
import { readAdministratorHome, readCustodianHome, readReporterHome } from "./data"

export const generateMetadata = titled("nav.dashboard")

export default async function Page() {
  const { id, name, role } = await requireViewer("/workspace/dashboard")
  if (role === "Custodian") {
    return <CustodianDashboard name={name} data={await readCustodianHome(id)} />
  }
  if (role === "Administrator") {
    return <AdministratorDashboard name={name} data={await readAdministratorHome(id)} />
  }
  return <ReporterDashboard name={name} data={await readReporterHome(id)} />
}
