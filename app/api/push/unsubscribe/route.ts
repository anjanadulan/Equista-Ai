import { readViewer } from "@/lib/auth/viewer"
import { isSameOriginJson, pushJson, readPushJson } from "@/lib/push/http"
import { removeSubscription } from "@/lib/push/subscriptions"
import { parsePushEndpoint } from "@/lib/push/validation"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

export async function POST(request: Request) {
  if (!isSameOriginJson(request)) return pushJson({ error: "Forbidden" }, 403)

  const { viewer } = await readViewer()
  if (!viewer) return pushJson({ error: "Unauthorized" }, 401)

  const body = (await readPushJson(request)) as { endpoint?: unknown } | undefined
  const endpoint = parsePushEndpoint(body?.endpoint)
  if (!endpoint) return pushJson({ error: "Invalid subscription" }, 400)

  // Only the owning profile's endpoint is removed. Other profiles' rows never match.
  return pushJson({ removed: await removeSubscription(viewer.id, endpoint) })
}
