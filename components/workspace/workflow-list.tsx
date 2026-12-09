import { getTranslator } from "@/lib/i18n/server"
import { FluidHover } from "@/components/ui/fluid-hover"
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

export async function WorkflowFilters<T extends string>({
  path,
  active,
  items,
}: {
  path: string
  active: T | null
  items: { value: T | null; label: string }[]
}) {
  const { t } = await getTranslator()
  return (
    <FluidHover as="nav" className="eq-segmented" selector="a" trackSelection aria-label={t("common.filterResults")}>
      {items.map(({ value, label }) => (
        <Link
          key={label}
          href={workflowHref(path, value)}
          aria-current={value === active ? "page" : undefined}
        >
          {label}
        </Link>
      ))}
    </FluidHover>
  )
}

export async function WorkflowPagination({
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
  const { t } = await getTranslator()
  if (page === 1 && !hasMore) return null
  return (
    <nav className="eq-list-pagination" aria-label={t("common.resultPages")}>
      {page > 1 && (
        <Link
          className="eq-action eq-action-secondary"
          href={workflowHref(path, filter, page - 1)}
        >
          {t("common.previous")}
        </Link>
      )}
      <span>{t("common.pageNumber", { number: page })}</span>
      {hasMore && (
        <Link
          className="eq-action eq-action-secondary"
          href={workflowHref(path, filter, page + 1)}
        >
          {t("common.next")}
        </Link>
      )}
    </nav>
  )
}
