import type { ListingFilters } from "@/lib/reports/model"

export function searchHref(filters: Partial<ListingFilters>, page = 1) {
  const query = new URLSearchParams()
  for (const field of ["q", "kind", "category", "zone"] as const) {
    const value = filters[field]
    if (value) query.set(field, value)
  }
  if (page > 1) query.set("page", String(page))
  return "/workspace/search" + (query.size ? "?" + query : "")
}
