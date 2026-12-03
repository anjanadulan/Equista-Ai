import { SearchScreen } from "@/components/workspace/report-listings"
import { requireViewer } from "@/lib/auth/viewer"
import type { SearchParams } from "@/lib/reports/model"
import { getReportTaxonomy, searchListings } from "@/lib/reports/repository"
import { parseSearchInput } from "@/lib/reports/validation"

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<SearchParams>
}) {
  const raw = await searchParams
  const filters = parseSearchInput(raw)
  const query = new URLSearchParams()
  if (!filters.invalid) {
    for (const field of ["q", "kind", "category", "zone"] as const) {
      if (filters[field]) query.set(field, filters[field])
    }
    if (filters.page > 1) query.set("page", String(filters.page))
  }
  const viewer = await requireViewer(
    "/workspace/search" + (query.size ? "?" + query : "")
  )
  const [taxonomy, results] = await Promise.all([
    getReportTaxonomy(),
    searchListings(filters),
  ])

  return (
    <SearchScreen
      key={JSON.stringify(filters)}
      {...taxonomy}
      {...results}
      filters={filters}
      canReport={viewer.role === "Reporter"}
    />
  )
}
