import { titled } from "@/lib/i18n/server"
import { randomUUID } from "node:crypto"
import { TaxonomyScreen } from "@/components/workspace/staff"
import { requireViewer } from "@/lib/auth/viewer"
import { getReportTaxonomy } from "@/lib/reports/repository"
import { readInstantCategories } from "@/lib/staff/repository"

export const generateMetadata = titled("nav.categories")

export default async function Page() {
  await requireViewer("/workspace/admin/categories", "Administrator")
  const [{ categories }, instant] = await Promise.all([getReportTaxonomy(), readInstantCategories()])
  return (
    <TaxonomyScreen
      taxonomy="categories"
      items={categories.map((item) => ({ ...item, instant: instant.get(item.id) }))}
      newId={randomUUID()}
    />
  )
}
