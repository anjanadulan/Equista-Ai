import { readViewer } from "@/lib/auth/viewer"
import { pushConfigFromEnv } from "@/lib/push/config"
import { isSameOriginJson, pushJson, readPushJson } from "@/lib/push/http"
import { saveSubscription } from "@/lib/push/subscriptions"
import { parsePushSubscription } from "@/lib/push/validation"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

export async function POST(request: Request) {
  if (!isSameOriginJson(request)) return pushJson({ error: "Forbidden" }, 403)

  const { viewer } = await readViewer()
  if (!viewer) return pushJson({ error: "Unauthorized" }, 401)
  if (!pushConfigFromEnv(process.env))
    return pushJson({ error: "Push notifications are unavailable" }, 503)

  const subscription = parsePushSubscription(await readPushJson(request))
  if (!subscription) return pushJson({ error: "Invalid subscription" }, 400)

  const result = await saveSubscription(viewer.id, subscription)
  if (result === "saved") return pushJson({ saved: true })
  if (result === "limit")
    return pushJson({ error: "Remove an older device before adding another." }, 409)
  return pushJson({ error: "Push notifications are unavailable" }, 503)
}
