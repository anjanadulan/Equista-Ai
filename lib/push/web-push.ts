// Web Push sender. Encryption (RFC 8291 aes128gcm) and VAPID signing (RFC 8292) come from
// the maintained `web-push` library. This module only builds the request with it and sends
// the request through the injected fetcher, so tests can capture and check the exact bytes.
import webpush from "web-push"
import type { PushConfig } from "./config"

export type PushSubscriptionKeys = {
  endpoint: string
  p256dh: string
  auth: string
}

export type PushResult = "sent" | "retry" | "gone" | "failed"

const PUSH_TTL_SECONDS = 24 * 60 * 60
const PUSH_TIMEOUT_MS = 10_000

export async function sendWebPush(
  subscription: PushSubscriptionKeys,
  payload: string,
  config: PushConfig,
  fetcher: typeof fetch = fetch
): Promise<PushResult> {
  let request: ReturnType<typeof webpush.generateRequestDetails>
  try {
    request = webpush.generateRequestDetails(
      { endpoint: subscription.endpoint, keys: { p256dh: subscription.p256dh, auth: subscription.auth } },
      payload,
      {
        vapidDetails: {
          subject: config.subject,
          publicKey: config.publicKey,
          privateKey: config.privateKey,
        },
        TTL: PUSH_TTL_SECONDS,
        urgency: "normal",
        contentEncoding: "aes128gcm",
      }
    )
  } catch {
    return "failed"
  }
  // A string payload always produces an encrypted body; a null body means a broken request.
  if (!request.body) return "failed"

  // Content-Length is left to fetch, which derives it from the body.
  const headers: Record<string, string> = {}
  for (const [name, value] of Object.entries(request.headers)) {
    if (name.toLowerCase() !== "content-length") headers[name] = String(value)
  }

  let status: number
  try {
    const response = await fetcher(request.endpoint, {
      method: request.method,
      redirect: "error",
      headers,
      body: new Uint8Array(request.body),
      signal: AbortSignal.timeout(PUSH_TIMEOUT_MS),
    })
    status = response.status
    await response.body?.cancel()
  } catch {
    return "retry"
  }

  if (status >= 200 && status < 300) return "sent"
  if (status === 404 || status === 410) return "gone"
  if (status === 408 || status === 425 || status === 429 || status >= 500) return "retry"
  return "failed"
}
