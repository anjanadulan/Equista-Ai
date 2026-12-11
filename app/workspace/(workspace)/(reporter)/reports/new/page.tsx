import { randomUUID } from "node:crypto"

import { ReportFormScreen } from "@/components/workspace/reports"
import { requireViewer } from "@/lib/auth/viewer"
import { getReportTaxonomy } from "@/lib/reports/repository"
import { toCampusInput } from "@/lib/reports/validation"

export default async function Page() {
  await requireViewer("/workspace/reports/new", "Reporter")
  const taxonomy = await getReportTaxonomy()
  const id = randomUUID()
  return (
    <ReportFormScreen
      key={id}
      id={id}
      {...taxonomy}
      latestEventAt={toCampusInput(new Date())}
    />
  )
}
