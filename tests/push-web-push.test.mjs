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
import {
  createVapidAuthorization,
  encryptPushPayload,
  sendWebPush,
} from "../lib/push/web-push.ts"
import { parsePushEndpoint, parsePushSubscription } from "../lib/push/validation.ts"

function makeVapid(wantShortKey = false) {
  // Fresh keys until the scalar encoding has the requested length. A leading zero byte gives 42 characters.
  for (let attempt = 0; attempt < 5000; attempt += 1) {
    const ecdh = createECDH("prime256v1")
    ecdh.generateKeys()
    const privateKey = ecdh.getPrivateKey().toString("base64url")
    if (wantShortKey ? privateKey.length === 42 : privateKey.length === 43) {
      return {
        publicKey: ecdh.getPublicKey(null, "uncompressed").toString("base64url"),
        privateKey,
        subject: "mailto:ops@nibm.lk",
      }
    }
  }
  throw new Error("No key of the requested length.")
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

test("aes128gcm payloads decrypt for the subscriber and reject tampering", () => {
  const user = subscriber()
  const payload = Buffer.from(buildPushPayload("Claim approved"))
  const body = encryptPushPayload(
    payload,
    Buffer.from(user.p256dh, "base64url"),
    Buffer.from(user.auth, "base64url")
  )
  assert.deepEqual(decrypt(body, { ...user }), payload)

  const tampered = Buffer.from(body)
  tampered[tampered.length - 1] ^= 0x01
  assert.throws(() => decrypt(tampered, { ...user }))
  assert.throws(() =>
    encryptPushPayload(Buffer.alloc(4079), Buffer.from(user.p256dh, "base64url"), Buffer.from(user.auth, "base64url"))
  )
})

test("VAPID authorization is an ES256 JWT for the endpoint origin", () => {
  const vapid = makeVapid()
  const config = pushConfigFromEnv({
    VAPID_PUBLIC_KEY: vapid.publicKey,
    VAPID_PRIVATE_KEY: vapid.privateKey,
    VAPID_SUBJECT: vapid.subject,
  })
  assert.ok(config)
  const endpoint = "https://web.push.apple.com/abc"
  const now = 1_800_000_000
  const header = createVapidAuthorization(endpoint, config, now)
  const match = /^vapid t=([^,]+), k=(\S+)$/.exec(header)
  assert.ok(match)
  assert.equal(match[2], vapid.publicKey)

  const [encodedHeader, encodedClaims, encodedSignature] = match[1].split(".")
  const claims = JSON.parse(Buffer.from(encodedClaims, "base64url").toString())
  assert.deepEqual(claims, { aud: "https://web.push.apple.com", exp: now + 43200, sub: vapid.subject })
  assert.deepEqual(JSON.parse(Buffer.from(encodedHeader, "base64url").toString()), {
    typ: "JWT",
    alg: "ES256",
  })

  const point = Buffer.from(vapid.publicKey, "base64url")
  const key = createPublicKey({
    key: {
      kty: "EC",
      crv: "P-256",
      x: point.subarray(1, 33).toString("base64url"),
      y: point.subarray(33, 65).toString("base64url"),
    },
    format: "jwk",
  })
  const signed = Buffer.from(encodedHeader + "." + encodedClaims)
  assert.equal(
    verify("sha256", signed, { key, dsaEncoding: "ieee-p1363" }, Buffer.from(encodedSignature, "base64url")),
    true
  )
})

test("provider status codes map to delivery outcomes", async () => {
  const vapid = makeVapid()
  const config = pushConfigFromEnv({
    VAPID_PUBLIC_KEY: vapid.publicKey,
    VAPID_PRIVATE_KEY: vapid.privateKey,
    VAPID_SUBJECT: vapid.subject,
  })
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
    let seen
    const fetcher = async (url, init) => {
      seen = { url, init }
      return new Response(null, { status })
    }
    assert.equal(await sendWebPush(subscription, buildPushPayload("Hi"), config, fetcher), expected)
    assert.equal(seen.url, subscription.endpoint)
    assert.equal(seen.init.redirect, "error")
    assert.equal(seen.init.headers["Content-Encoding"], "aes128gcm")
    assert.match(seen.init.headers.Authorization, /^vapid t=/)
  }
  assert.equal(
    await sendWebPush(subscription, "{}", config, async () => {
      throw new Error("network")
    }),
    "retry"
  )
})

test("configuration and subscription inputs are validated", () => {
  const vapid = makeVapid()
  const env = { VAPID_PUBLIC_KEY: vapid.publicKey, VAPID_PRIVATE_KEY: vapid.privateKey, VAPID_SUBJECT: vapid.subject }
  assert.equal(pushConfigFromEnv({}), null)
  assert.equal(pushConfigFromEnv({ ...env, VAPID_SUBJECT: "ops@nibm.lk" }), null)
  assert.equal(pushConfigFromEnv({ ...env, VAPID_PRIVATE_KEY: "short" }), null)
  assert.ok(pushConfigFromEnv(env))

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
  const vapid = makeVapid()
  const config = pushConfigFromEnv({ VAPID_PUBLIC_KEY: vapid.publicKey, VAPID_PRIVATE_KEY: vapid.privateKey, VAPID_SUBJECT: vapid.subject })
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

test("a VAPID scalar with a leading zero byte is accepted and still signs", () => {
  const vapid = makeVapid(true)
  assert.equal(vapid.privateKey.length, 42)
  const config = pushConfigFromEnv({
    VAPID_PUBLIC_KEY: vapid.publicKey,
    VAPID_PRIVATE_KEY: vapid.privateKey,
    VAPID_SUBJECT: vapid.subject,
  })
  assert.ok(config)
  const header = createVapidAuthorization("https://fcm.googleapis.com/x", config, 1_800_000_000)
  const [, token] = /^vapid t=([^,]+),/.exec(header)
  const [encodedHeader, encodedClaims, encodedSignature] = token.split(".")
  const point = Buffer.from(vapid.publicKey, "base64url")
  const key = createPublicKey({
    key: {
      kty: "EC",
      crv: "P-256",
      x: point.subarray(1, 33).toString("base64url"),
      y: point.subarray(33, 65).toString("base64url"),
    },
    format: "jwk",
  })
  assert.equal(
    verify(
      "sha256",
      Buffer.from(encodedHeader + "." + encodedClaims),
      { key, dsaEncoding: "ieee-p1363" },
      Buffer.from(encodedSignature, "base64url")
    ),
    true
  )
})
