import assert from "node:assert/strict"
import {
  createDecipheriv,
  createECDH,
  createPublicKey,
  hkdfSync,
  randomBytes,
  verify,
} from "node:crypto"
import test from "node:test"
import { pushConfigFromEnv } from "../lib/push/config.ts"
import { buildPushPayload, runPushDeliveries } from "../lib/push/delivery.ts"
import { sendWebPush } from "../lib/push/web-push.ts"
import { parsePushEndpoint, parsePushSubscription } from "../lib/push/validation.ts"

// Mirrors `npx web-push generate-vapid-keys`: the 32-byte scalar is zero-padded and encoded
// as URL-safe base64 (43 characters). With leadingZero, the scalar starts with a zero byte.
function makeVapid({ leadingZero = false } = {}) {
  for (let attempt = 0; attempt < 5000; attempt += 1) {
    const ecdh = createECDH("prime256v1")
    ecdh.generateKeys()
    const raw = ecdh.getPrivateKey()
    const scalar = Buffer.concat([Buffer.alloc(32 - raw.length), raw])
    if (leadingZero && scalar[0] !== 0) continue
    return {
      publicKey: ecdh.getPublicKey(null, "uncompressed").toString("base64url"),
      privateKey: scalar.toString("base64url"),
      subject: "mailto:ops@nibm.lk",
    }
  }
  throw new Error("No key with the requested shape.")
}

function configFrom(vapid) {
  return pushConfigFromEnv({
    VAPID_PUBLIC_KEY: vapid.publicKey,
    VAPID_PRIVATE_KEY: vapid.privateKey,
    VAPID_SUBJECT: vapid.subject,
  })
}

function subscriber() {
  const ecdh = createECDH("prime256v1")
  ecdh.generateKeys()
  return {
    ecdh,
    p256dh: ecdh.getPublicKey(null, "uncompressed").toString("base64url"),
    auth: randomBytes(16).toString("base64url"),
  }
}

const hkdf = (ikm, salt, info, length) =>
  Buffer.from(hkdfSync("sha256", ikm, salt, info, length))

// Independent RFC 8291 receiver: derives the same keys from the subscriber's private key.
// This is the verification oracle for the library's encryption.
function decrypt(body, subscription) {
  const salt = body.subarray(0, 16)
  const recordSize = body.readUInt32BE(16)
  const keyIdLength = body[20]
  const serverPublic = body.subarray(21, 21 + keyIdLength)
  const ciphertext = body.subarray(21 + keyIdLength)
  const userPublic = Buffer.from(subscription.p256dh, "base64url")
  const authSecret = Buffer.from(subscription.auth, "base64url")
  const shared = subscription.ecdh.computeSecret(serverPublic)
  const ikm = hkdf(
    shared,
    authSecret,
    Buffer.concat([Buffer.from("WebPush: info\0"), userPublic, serverPublic]),
    32
  )
  const key = hkdf(ikm, salt, Buffer.from("Content-Encoding: aes128gcm\0"), 16)
  const nonce = hkdf(ikm, salt, Buffer.from("Content-Encoding: nonce\0"), 12)
  const tag = ciphertext.subarray(ciphertext.length - 16)
  const decipher = createDecipheriv("aes-128-gcm", key, nonce)
  decipher.setAuthTag(tag)
  const padded = Buffer.concat([
    decipher.update(ciphertext.subarray(0, ciphertext.length - 16)),
    decipher.final(),
  ])
  assert.equal(recordSize, 4096)
  assert.equal(padded[padded.length - 1], 0x02)
  return padded.subarray(0, padded.length - 1)
}

// Records the request that sendWebPush would have sent and answers with a fixed status.
function capturingFetcher(status = 201) {
  const calls = []
  const fetcher = async (url, init) => {
    calls.push({ url, init })
    return new Response(null, { status })
  }
  return { calls, fetcher }
}

// Independent ES256 check of the `vapid t=<jwt>, k=<key>` Authorization header.
function verifyVapidHeader(authorization, publicKey) {
  const match = /^vapid t=([^,]+), k=(\S+)$/.exec(authorization)
  assert.ok(match, "Authorization must be `vapid t=<jwt>, k=<public key>`")
  assert.equal(match[2], publicKey)

  const [encodedHeader, encodedClaims, encodedSignature] = match[1].split(".")
  const point = Buffer.from(publicKey, "base64url")
  const key = createPublicKey({
    key: {
      kty: "EC",
      crv: "P-256",
      x: point.subarray(1, 33).toString("base64url"),
      y: point.subarray(33, 65).toString("base64url"),
    },
    format: "jwk",
  })
  const valid = verify(
    "sha256",
    Buffer.from(encodedHeader + "." + encodedClaims),
    { key, dsaEncoding: "ieee-p1363" },
    Buffer.from(encodedSignature, "base64url")
  )
  return {
    valid,
    header: JSON.parse(Buffer.from(encodedHeader, "base64url").toString()),
    claims: JSON.parse(Buffer.from(encodedClaims, "base64url").toString()),
  }
}

test("sendWebPush sends a request the subscriber can decrypt, with the expected headers", async () => {
  const vapid = makeVapid()
  const config = configFrom(vapid)
  const user = subscriber()
  const subscription = {
    endpoint: "https://fcm.googleapis.com/fcm/send/abc",
    p256dh: user.p256dh,
    auth: user.auth,
  }
  const payload = buildPushPayload("Claim approved")
  const { calls, fetcher } = capturingFetcher(201)

  const before = Math.floor(Date.now() / 1000)
  assert.equal(await sendWebPush(subscription, payload, config, fetcher), "sent")
  const after = Math.floor(Date.now() / 1000)

  assert.equal(calls.length, 1)
  const { url, init } = calls[0]
  assert.equal(url, subscription.endpoint)
  assert.equal(init.method, "POST")
  assert.equal(init.redirect, "error")
  assert.ok(init.signal instanceof AbortSignal)

  assert.equal(init.headers.TTL, "86400")
  assert.equal(init.headers.Urgency, "normal")
  assert.equal(init.headers["Content-Encoding"], "aes128gcm")
  assert.equal(init.headers["Content-Type"], "application/octet-stream")
  assert.equal(init.headers["Content-Length"], undefined)

  const body = Buffer.from(init.body)
  assert.deepEqual(decrypt(body, { ...user }), Buffer.from(payload))

  const tampered = Buffer.from(body)
  tampered[tampered.length - 1] ^= 0x01
  assert.throws(() => decrypt(tampered, { ...user }))

  const { valid, header, claims } = verifyVapidHeader(init.headers.Authorization, vapid.publicKey)
  assert.equal(valid, true)
  assert.deepEqual(header, { typ: "JWT", alg: "ES256" })
  assert.equal(claims.aud, "https://fcm.googleapis.com")
  assert.equal(claims.sub, vapid.subject)
  assert.ok(claims.exp >= before + 43200 - 5 && claims.exp <= after + 43200 + 5, "exp is about 12 hours ahead")
})

test("a VAPID scalar with a leading zero byte still produces a valid signature", async () => {
  const vapid = makeVapid({ leadingZero: true })
  assert.equal(vapid.privateKey.length, 43)
  assert.equal(vapid.privateKey[0], "A")
  const config = configFrom(vapid)
  assert.ok(config)

  const user = subscriber()
  const { calls, fetcher } = capturingFetcher(201)
  const endpoint = "https://updates.push.services.mozilla.com/wpush/v2/abc"
  await sendWebPush({ endpoint, p256dh: user.p256dh, auth: user.auth }, "{}", config, fetcher)

  const { valid, claims } = verifyVapidHeader(calls[0].init.headers.Authorization, vapid.publicKey)
  assert.equal(valid, true)
  assert.equal(claims.aud, "https://updates.push.services.mozilla.com")
})

test("provider status codes map to delivery outcomes", async () => {
  const config = configFrom(makeVapid())
  const user = subscriber()
  const subscription = {
    endpoint: "https://fcm.googleapis.com/fcm/send/abc",
    p256dh: user.p256dh,
    auth: user.auth,
  }
  const cases = [
    [201, "sent"], [404, "gone"], [410, "gone"], [429, "retry"], [503, "retry"],
    [400, "failed"], [403, "failed"],
  ]
  for (const [status, expected] of cases) {
    const { calls, fetcher } = capturingFetcher(status)
    assert.equal(await sendWebPush(subscription, buildPushPayload("Hi"), config, fetcher), expected)
    assert.equal(calls[0].url, subscription.endpoint)
  }
  assert.equal(
    await sendWebPush(subscription, buildPushPayload("Hi"), config, async () => {
      throw new Error("network")
    }),
    "retry"
  )
})

test("a subscription the library cannot encrypt for is failed without a request", async () => {
  const config = configFrom(makeVapid())
  const user = subscriber()
  const { calls, fetcher } = capturingFetcher(201)
  const outcome = await sendWebPush(
    { endpoint: "https://fcm.googleapis.com/fcm/send/abc", p256dh: "AAAA", auth: user.auth },
    buildPushPayload("Hi"),
    config,
    fetcher
  )
  assert.equal(outcome, "failed")
  assert.equal(calls.length, 0)
})

test("configuration and subscription inputs are validated", () => {
  const vapid = makeVapid()
  const env = { VAPID_PUBLIC_KEY: vapid.publicKey, VAPID_PRIVATE_KEY: vapid.privateKey, VAPID_SUBJECT: vapid.subject }
  assert.equal(pushConfigFromEnv({}), null)
  assert.equal(pushConfigFromEnv({ ...env, VAPID_SUBJECT: "ops@nibm.lk" }), null)
  assert.equal(pushConfigFromEnv({ ...env, VAPID_PRIVATE_KEY: "short" }), null)
  assert.ok(pushConfigFromEnv(env))

  // The library and `web-push generate-vapid-keys` both use the padded 43-character form.
  // A 42-character key has its leading zero byte stripped, and the library rejects it.
  const stripped = makeVapid({ leadingZero: true })
  const strippedKey = Buffer.from(stripped.privateKey, "base64url").subarray(1).toString("base64url")
  assert.equal(strippedKey.length, 42)
  assert.equal(
    pushConfigFromEnv({ ...env, VAPID_PRIVATE_KEY: strippedKey, VAPID_PUBLIC_KEY: stripped.publicKey }),
    null
  )

  const user = subscriber()
  const valid = { endpoint: "https://fcm.googleapis.com/fcm/send/xyz", keys: { p256dh: user.p256dh, auth: user.auth } }
  assert.deepEqual(parsePushSubscription(valid), { endpoint: valid.endpoint, p256dh: user.p256dh, auth: user.auth })
  assert.equal(parsePushEndpoint("http://fcm.googleapis.com/x"), null)
  assert.equal(parsePushEndpoint("https://evil.example/x"), null)
  assert.equal(parsePushEndpoint("https://10.0.0.1/x"), null)
  assert.equal(parsePushEndpoint("https://user:pw@fcm.googleapis.com/x"), null)
  assert.equal(parsePushSubscription({ ...valid, keys: { p256dh: "AAAA", auth: user.auth } }), null)
  assert.equal(parsePushSubscription({ ...valid, keys: { p256dh: user.p256dh, auth: "short" } }), null)
})

test("delivery reports lost leases without throwing", async () => {
  const config = configFrom(makeVapid())
  const counts = await runPushDeliveries({
    config,
    lease: async () => [
      { notificationId: "n", subscriptionId: "s", leaseToken: "t", endpoint: "https://fcm.googleapis.com/x", p256dh: "p", auth: "a", title: "T" },
    ],
    finish: async () => false,
    send: async () => "sent",
  })
  assert.equal(counts.lost, 1)
  assert.equal(counts.sent, 0)
})
