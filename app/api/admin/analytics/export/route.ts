import { getTranslator } from "@/lib/i18n/server"
import { buildAnalyticsCsv } from "@/lib/analytics/csv"
import { getAnalyticsSummary } from "@/lib/analytics/repository"
import { resolveRange } from "@/lib/analytics/range"
import { readViewer } from "@/lib/auth/viewer"
import { consumeRateLimit } from "@/lib/rate-limit"

const headers = { "Cache-Control": "private, no-store" }

export async function GET(request: Request) {
  const { t } = await getTranslator()
  try {
    const { status, viewer } = await readViewer()
    if (!viewer) {
      return new Response(null, { status: status === "signed-out" ? 401 : 403, headers })
    }
    if (viewer.role !== "Administrator") {
      return new Response(null, { status: 403, headers })
    }

    const url = new URL(request.url)
    const range = resolveRange({
      range: url.searchParams.get("range"),
      from: url.searchParams.get("from"),
      to: url.searchParams.get("to"),
    })

    const limit = await consumeRateLimit(viewer.id, "analytics_export")
    if (!limit.ok) {
      return new Response(t("errors.exportRateLimited"), {
        status: 429,
        headers: { ...headers, "Retry-After": String(limit.retryAfterSeconds) },
      })
    }

    const summary = await getAnalyticsSummary(viewer.id, range)
    return new Response(buildAnalyticsCsv(summary), {
      headers: {
        ...headers,
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="${range.filename}"`,
        "X-Content-Type-Options": "nosniff",
      },
    })
  } catch {
    return new Response(t("errors.analyticsExportUnavailable"), {
      status: 503,
      headers,
    })
  }
}
