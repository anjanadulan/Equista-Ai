import { createHash, timingSafeEqual } from "node:crypto"
import { deliverNotificationEmails } from "@/lib/notifications/email"
import { deliverNotificationPushes } from "@/lib/notifications/push-delivery"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

function digest(value: string) {
  return createHash("sha256").update(value).digest()
}

export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET
  const authorization = request.headers.get("authorization") ?? ""
  const validToken = timingSafeEqual(
    digest(authorization),
    digest("Bearer " + (secret ?? ""))
  )
  if (!secret || !validToken) {
    return Response.json({ error: "Unauthorized" }, { status: 401 })
  }

  try {
    // Push runs independently: its failures are reported as push.error and never
    // change the email result.
    const push = await deliverNotificationPushes().catch(() => ({ error: true }))
    return Response.json({ ...(await deliverNotificationEmails()), push })
  } catch {
    return Response.json(
      { error: "Notification delivery unavailable" },
      { status: 503 }
    )
  }
}
