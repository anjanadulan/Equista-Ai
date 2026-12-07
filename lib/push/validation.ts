// Browser push endpoints are fetched by this server, so they must be HTTPS URLs on
// known push services. This keeps the subscribe route from becoming an outbound proxy.
const PUSH_SERVICE_HOSTS = [
  "fcm.googleapis.com",
  "push.services.mozilla.com",
  "notify.windows.com",
  "push.apple.com",
]

export type PushSubscriptionInput = {
  endpoint: string
  p256dh: string
  auth: string
}

export function parsePushEndpoint(value: unknown): string | null {
  if (typeof value !== "string" || value.length > 2048) return null
  let url: URL
  try {
    url = new URL(value)
  } catch {
    return null
  }
  const host = url.hostname.toLowerCase()
  const allowed = PUSH_SERVICE_HOSTS.some(
    (service) => host === service || host.endsWith("." + service)
  )
  if (
    url.protocol !== "https:" ||
    url.username ||
    url.password ||
    (url.port !== "" && url.port !== "443") ||
    !allowed ||
    /[\s\u0000-\u001f\u007f]/.test(value)
  )
    return null
  return url.href
}

export function parsePushSubscription(input: unknown): PushSubscriptionInput | null {
  if (!input || typeof input !== "object") return null
  const { endpoint, keys } = input as Record<string, unknown>
  const normalizedEndpoint = parsePushEndpoint(endpoint)
  if (!normalizedEndpoint || !keys || typeof keys !== "object") return null

  const { p256dh, auth } = keys as Record<string, unknown>
  if (typeof p256dh !== "string" || !/^[A-Za-z0-9_-]{87}$/.test(p256dh)) return null
  if (typeof auth !== "string" || !/^[A-Za-z0-9_-]{22}$/.test(auth)) return null
  const point = Buffer.from(p256dh, "base64url")
  if (point.length !== 65 || point[0] !== 0x04) return null
  if (Buffer.from(auth, "base64url").length !== 16) return null

  return { endpoint: normalizedEndpoint, p256dh, auth }
}
