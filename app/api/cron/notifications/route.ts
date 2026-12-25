import { createHash, timingSafeEqual } from "node:crypto"
import { setTimeout as sleep } from "node:timers/promises"
import { deliverNotificationEmails } from "@/lib/notifications/email"
import { deliverNotificationPushes } from "@/lib/notifications/push-delivery"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"
export const maxDuration = 60

/** No new batch starts after this, so the last one ends within `maxDuration`. */
const TIME_FOR_BATCHES = 35_000
/** Between batches, to stay below the email provider's requests per second. */
const PAUSE = 1_000

function digest(value: string) {
  return createHash("sha256").update(value).digest()
}

type Counts = Record<string, number | boolean>

/**
 * One batch is small. A schedule may run only once a day, so keep going until a batch
 * comes back empty. Failed deliveries wait for their retry time and do not repeat here.
 */
async function drain(deliver: () => Promise<Counts>) {
  const end = Date.now() + TIME_FOR_BATCHES
  const total: Counts = {}
  for (;;) {
    const batch = await deliver()
    let handled = 0
    for (const [key, value] of Object.entries(batch)) {
      if (typeof value !== "number") total[key] = value
      else {
        total[key] = Number(total[key] ?? 0) + value
        handled += value
      }
    }
    if (!handled || Date.now() + PAUSE > end) return total
    await sleep(PAUSE)
  }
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

  // Push runs independently: its failures are reported as push.error and never
  // change the email result.
  const [email, push] = await Promise.allSettled([
    drain(deliverNotificationEmails),
    drain(deliverNotificationPushes),
  ])
  if (email.status === "rejected") {
    return Response.json(
      { error: "Notification delivery unavailable" },
      { status: 503 }
    )
  }
  return Response.json({
    ...email.value,
    push: push.status === "fulfilled" ? push.value : { error: true },
  })
}
