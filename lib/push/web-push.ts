// Web Push sender (RFC 8291 aes128gcm payload encryption, RFC 8188 record format and
// RFC 8292 VAPID). Uses only node:crypto, so no third-party push library is needed.
import {
  createCipheriv,
  createECDH,
  createPrivateKey,
  hkdfSync,
  randomBytes,
  sign,
} from "node:crypto"
import type { PushConfig } from "./config"

export type PushSubscriptionKeys = {
  endpoint: string
  p256dh: string
  auth: string
}

export type PushResult = "sent" | "retry" | "gone" | "failed"

const RECORD_SIZE = 4096
const MAX_PAYLOAD_BYTES = RECORD_SIZE - 17 - 1 // record header and padding delimiter
const VAPID_LIFETIME_SECONDS = 12 * 60 * 60
const PUSH_TTL_SECONDS = 24 * 60 * 60

function hkdf(ikm: Buffer, salt: Buffer, info: Buffer, length: number) {
  return Buffer.from(hkdfSync("sha256", ikm, salt, info, length))
}

export function encryptPushPayload(
  payload: Buffer,
  subscriberPublicKey: Buffer,
  authSecret: Buffer
): Buffer {
  if (payload.length > MAX_PAYLOAD_BYTES) throw new Error("Push payload is too large.")
  if (subscriberPublicKey.length !== 65 || subscriberPublicKey[0] !== 0x04)
    throw new Error("Invalid subscriber key.")
  if (authSecret.length !== 16) throw new Error("Invalid subscriber auth secret.")

  const ephemeral = createECDH("prime256v1")
  ephemeral.generateKeys()
  const serverPublicKey = ephemeral.getPublicKey(null, "uncompressed")
  const sharedSecret = ephemeral.computeSecret(subscriberPublicKey)

  const salt = randomBytes(16)
  const keyInfo = Buffer.concat([
    Buffer.from("WebPush: info\0"),
    subscriberPublicKey,
    serverPublicKey,
  ])
  const ikm = hkdf(sharedSecret, authSecret, keyInfo, 32)
  const contentKey = hkdf(ikm, salt, Buffer.from("Content-Encoding: aes128gcm\0"), 16)
  const nonce = hkdf(ikm, salt, Buffer.from("Content-Encoding: nonce\0"), 12)

  const cipher = createCipheriv("aes-128-gcm", contentKey, nonce)
  const ciphertext = Buffer.concat([
    cipher.update(Buffer.concat([payload, Buffer.from([0x02])])),
    cipher.final(),
    cipher.getAuthTag(),
  ])

  const recordSize = Buffer.alloc(4)
  recordSize.writeUInt32BE(RECORD_SIZE)
  return Buffer.concat([
    salt,
    recordSize,
    Buffer.from([serverPublicKey.length]),
    serverPublicKey,
    ciphertext,
  ])
}

function vapidPrivateKey(config: PushConfig) {
  const publicKey = Buffer.from(config.publicKey, "base64url")
  return createPrivateKey({
    key: {
      kty: "EC",
      crv: "P-256",
      x: publicKey.subarray(1, 33).toString("base64url"),
      y: publicKey.subarray(33, 65).toString("base64url"),
      d: Buffer.concat([
        Buffer.alloc(32 - Buffer.from(config.privateKey, "base64url").length),
        Buffer.from(config.privateKey, "base64url"),
      ]).toString("base64url"),
    },
    format: "jwk",
  })
}

export function createVapidAuthorization(
  endpoint: string,
  config: PushConfig,
  nowSeconds = Math.floor(Date.now() / 1000)
) {
  const header = Buffer.from(JSON.stringify({ typ: "JWT", alg: "ES256" })).toString("base64url")
  const claims = Buffer.from(
    JSON.stringify({
      aud: new URL(endpoint).origin,
      exp: nowSeconds + VAPID_LIFETIME_SECONDS,
      sub: config.subject,
    })
  ).toString("base64url")
  const input = header + "." + claims
  const signature = sign("sha256", Buffer.from(input), {
    key: vapidPrivateKey(config),
    dsaEncoding: "ieee-p1363",
  })
  return "vapid t=" + input + "." + signature.toString("base64url") + ", k=" + config.publicKey
}

export async function sendWebPush(
  subscription: PushSubscriptionKeys,
  payload: string,
  config: PushConfig,
  fetcher: typeof fetch = fetch
): Promise<PushResult> {
  let body: Buffer
  try {
    body = encryptPushPayload(
      Buffer.from(payload),
      Buffer.from(subscription.p256dh, "base64url"),
      Buffer.from(subscription.auth, "base64url")
    )
  } catch {
    return "failed"
  }

  let status: number
  try {
    const response = await fetcher(subscription.endpoint, {
      method: "POST",
      redirect: "error",
      headers: {
        Authorization: createVapidAuthorization(subscription.endpoint, config),
        "Content-Encoding": "aes128gcm",
        "Content-Type": "application/octet-stream",
        TTL: String(PUSH_TTL_SECONDS),
        Urgency: "normal",
      },
      body: new Uint8Array(body),
      signal: AbortSignal.timeout(10_000),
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
