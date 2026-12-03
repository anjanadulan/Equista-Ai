import Link from "next/link"
import { positiveInteger } from "@/lib/reports/validation"

export function selectedPage(value: string | string[] | undefined) {
  return positiveInteger(value) ?? 1
}

export function workflowHref(path: string, filter: string | null, page = 1) {
  const query = new URLSearchParams()
  if (filter) query.set("filter", filter)
  if (page > 1) query.set("page", String(page))
  return query.size ? path + "?" + query : path
}

export function WorkflowFilters<T extends string>({
  path,
  active,
  items,
}: {
  path: string
  active: T | null
  items: { value: T | null; label: string }[]
}) {
  return (
    <nav className="demo-segmented" aria-label="Filter results">
      {items.map(({ value, label }) => (
        <Link
          key={label}
          href={workflowHref(path, value)}
          aria-current={value === active ? "page" : undefined}
        >
          {label}
        </Link>
      ))}
    </nav>
  )
}

export function WorkflowPagination({
  path,
  filter = null,
  page,
  hasMore,
}: {
  path: string
  filter?: string | null
  page: number
  hasMore: boolean
}) {
  if (page === 1 && !hasMore) return null
  return (
    <nav className="demo-list-pagination" aria-label="Result pages">
      {page > 1 && (
        <Link
          className="demo-action demo-action-secondary"
          href={workflowHref(path, filter, page - 1)}
        >
          Previous
        </Link>
      )}
      <span>Page {page}</span>
      {hasMore && (
        <Link
          className="demo-action demo-action-secondary"
          href={workflowHref(path, filter, page + 1)}
        >
          Next
        </Link>
      )}
    </nav>
  )
}
