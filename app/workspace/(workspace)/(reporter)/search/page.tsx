import { getTranslator } from "@/lib/i18n/server"
import Link from "next/link"
import { SearchScreen } from "@/components/workspace/report-listings"
import { PhotoSearchForm } from "@/lib/photo-search/form"
import { requireViewer } from "@/lib/auth/viewer"
import type { SearchParams } from "@/lib/reports/model"
import { getReportTaxonomy, searchListings } from "@/lib/reports/repository"
import { parseSearchInput } from "@/lib/reports/validation"

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<SearchParams>
}) {
  const { t } = await getTranslator()
  const raw = await searchParams
  const filters = parseSearchInput(raw)
  const query = new URLSearchParams()
  if (raw.mode === "photo") query.set("mode", "photo")
  if (!filters.invalid) {
    for (const field of ["q", "kind", "category", "zone"] as const) {
      if (filters[field]) query.set(field, filters[field])
    }
    if (filters.page > 1) query.set("page", String(filters.page))
  }
  await requireViewer(
    "/workspace/search" + (query.size ? "?" + query : "")
  )
  if (raw.mode === "photo") return <PhotoSearchForm {...await getReportTaxonomy()} />
  const [taxonomy, results] = await Promise.all([
    getReportTaxonomy(),
    searchListings(filters),
  ])

  return (
    <>
      <Link href="/workspace/search?mode=photo">{t("search.searchByPhoto")}</Link>
      <SearchScreen
        key={JSON.stringify(filters)}
        {...taxonomy}
        {...results}
        filters={filters}
      />
    </>
  )
}
