import { createHash, timingSafeEqual } from "node:crypto"
import { deliverNotificationEmails } from "@/lib/notifications/email"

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
    return Response.json(await deliverNotificationEmails())
  } catch {
    return Response.json(
      { error: "Notification delivery unavailable" },
      { status: 503 }
    )
  }
}
