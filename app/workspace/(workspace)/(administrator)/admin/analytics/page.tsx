import { titled } from "@/lib/i18n/server"
import { AnalyticsScreen } from "@/components/workspace/analytics"
import { getAnalyticsSummary } from "@/lib/analytics/repository"
import { rangeQuery, resolveRange } from "@/lib/analytics/range"
import { requireViewer } from "@/lib/auth/viewer"

type AnalyticsParams = {
  range?: string | string[]
  from?: string | string[]
  to?: string | string[]
}

function first(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value
}

export const generateMetadata = titled("nav.analytics")

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<AnalyticsParams>
}) {
  const params = await searchParams
  const range = resolveRange({
    range: first(params.range),
    from: first(params.from),
    to: first(params.to),
  })
  const viewer = await requireViewer(
    `/workspace/admin/analytics?${rangeQuery(range)}`,
    "Administrator"
  )
  const summary = await getAnalyticsSummary(viewer.id, range)
  return <AnalyticsScreen summary={summary} range={range} />
}
