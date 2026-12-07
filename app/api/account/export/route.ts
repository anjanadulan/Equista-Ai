import { getTranslator } from "@/lib/i18n/server"
import { exportAccount } from "@/lib/account/export"
import { readViewer } from "@/lib/auth/viewer"
import { consumeRateLimit } from "@/lib/rate-limit"

const headers = { "Cache-Control": "private, no-store" }

export async function GET() {
  const { t } = await getTranslator()
  try {
    const { status, viewer } = await readViewer()
    if (!viewer) {
      return new Response(null, { status: status === "signed-out" ? 401 : 403, headers })
    }

    const limit = await consumeRateLimit(viewer.id, "data_export")
    if (!limit.ok) {
      return new Response(t("errors.exportRateLimited"), {
        status: 429,
        headers: { ...headers, "Retry-After": String(limit.retryAfterSeconds) },
      })
    }

    const data = await exportAccount(viewer)
    if (!data) return new Response(null, { status: 403, headers })
    return Response.json(data, {
      headers: {
        ...headers,
        "Content-Disposition": 'attachment; filename="equista-account.json"',
        "X-Content-Type-Options": "nosniff",
      },
    })
  } catch {
    return new Response(t("errors.accountExportUnavailable"), { status: 503, headers })
  }
}
