import { randomUUID } from "node:crypto"
import { TaxonomyScreen } from "@/components/workspace/staff"
import { requireViewer } from "@/lib/auth/viewer"
import { getReportTaxonomy } from "@/lib/reports/repository"

export default async function Page() {
  await requireViewer("/workspace/admin/categories", "Administrator")
  const { categories } = await getReportTaxonomy()
  return (
    <TaxonomyScreen
      taxonomy="categories"
      items={categories}
      newId={randomUUID()}
    />
  )
}
