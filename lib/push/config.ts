// Web push settings are read from the server environment only. VAPID_PUBLIC_KEY is
// public by design. VAPID_PRIVATE_KEY must never reach the browser or logs.
export type PushConfig = {
  publicKey: string
  privateKey: string
  subject: string
}

const PUBLIC_KEY_PATTERN = /^[A-Za-z0-9_-]{87}$/ // 65-byte uncompressed P-256 point
// A 32-byte scalar with a leading zero byte encodes to 42 characters.
const PRIVATE_KEY_PATTERN = /^[A-Za-z0-9_-]{42,43}$/

// Returns null when push is not configured, so delivery stays a no-op.
export function pushConfigFromEnv(env: NodeJS.ProcessEnv): PushConfig | null {
  const publicKey = env.VAPID_PUBLIC_KEY?.trim()
  const privateKey = env.VAPID_PRIVATE_KEY?.trim()
  const subject = env.VAPID_SUBJECT?.trim()
  if (!publicKey || !privateKey || !subject) return null
  if (!PUBLIC_KEY_PATTERN.test(publicKey) || !PRIVATE_KEY_PATTERN.test(privateKey))
    return null
  if (Buffer.from(privateKey, "base64url").length > 32) return null
  if (Buffer.from(publicKey, "base64url")[0] !== 0x04) return null
  if (!subject.startsWith("mailto:") && !subject.startsWith("https://")) return null
  return { publicKey, privateKey, subject }
}
