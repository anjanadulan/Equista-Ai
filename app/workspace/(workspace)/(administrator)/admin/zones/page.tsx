import { randomUUID } from "node:crypto"
import { TaxonomyScreen } from "@/components/workspace/staff"
import { requireViewer } from "@/lib/auth/viewer"
import { getReportTaxonomy } from "@/lib/reports/repository"

export default async function Page() {
  await requireViewer("/workspace/admin/zones", "Administrator")
  const { zones } = await getReportTaxonomy()
  return <TaxonomyScreen taxonomy="zones" items={zones} newId={randomUUID()} />
}
