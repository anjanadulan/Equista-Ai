import "server-only"

import { campusEmail } from "@/lib/auth/policy"
import {
  finishNotificationEmail,
  leaseNotificationEmails,
  type PendingEmailDelivery as Delivery,
} from "@/lib/notifications/repository"

/** `refused`: the provider said it did not send it. `retry`: it may have been sent. */
type DeliveryResult = "sent" | "retry" | "refused" | "failed"

async function sendNotificationEmail(
  delivery: Delivery,
  apiKey: string,
  from: string,
  inboxUrl: string
): Promise<DeliveryResult> {
  const to = campusEmail(delivery.email)
  if (!to) return "failed"

  try {
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      redirect: "error",
      headers: {
        Authorization: "Bearer " + apiKey,
        "Content-Type": "application/json",
        "Idempotency-Key": "equista-notification/" + delivery.notification_id,
      },
      body: JSON.stringify({
        from,
        to: [to],
        subject: delivery.title,
        text: delivery.title + "\n\n" + inboxUrl,
      }),
      signal: AbortSignal.timeout(10_000),
    })

    if (response.ok) return "sent"
    if ([408, 409, 502, 504].includes(response.status)) return "retry"
    if ([425, 429].includes(response.status) || response.status >= 500)
      return "refused"
    return "failed"
  } catch {
    return "retry"
  }
}

function getInboxUrl() {
  const origin = new URL(process.env.NOTIFICATION_APP_ORIGIN ?? "")
  if (
    origin.protocol !== "https:" ||
    origin.username ||
    origin.password ||
    origin.pathname !== "/" ||
    origin.search ||
    origin.hash
  ) {
    throw new Error("NOTIFICATION_APP_ORIGIN must be an HTTPS origin.")
  }
  return new URL("/workspace/inbox", origin).href
}

export async function deliverNotificationEmails() {
  const apiKey = process.env.RESEND_API_KEY?.trim()
  const from = process.env.NOTIFICATION_EMAIL_FROM?.trim()
  if (!apiKey || !from) return { enabled: false, sent: 0, retry: 0, failed: 0 }

  const inboxUrl = getInboxUrl()
  const deliveries = await leaseNotificationEmails()

  const settled = await Promise.allSettled(
    deliveries.map(async (delivery) => {
      const result = await sendNotificationEmail(
        delivery,
        apiKey,
        from,
        inboxUrl
      )
      const finished = await finishNotificationEmail(
        delivery.notification_id,
        delivery.lease_token,
        result
      )
      if (!finished)
        throw new Error("Notification email lease was lost.")
      return result
    })
  )

  const counts = { enabled: true, sent: 0, retry: 0, failed: 0 }
  for (const delivery of settled) {
    if (delivery.status === "rejected")
      throw new Error("Unable to record notification email delivery.")
    counts[delivery.value === "refused" ? "retry" : delivery.value] += 1
  }
  return counts
}
