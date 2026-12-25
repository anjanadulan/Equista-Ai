import assert from "node:assert/strict"
import { createECDH, randomBytes, randomUUID } from "node:crypto"
import test from "node:test"
import { pushConfigFromEnv } from "../lib/push/config.ts"
import { runPushDeliveries } from "../lib/push/delivery.ts"
import { freshDatabase } from "./db-fixture.mjs"

function subscriberKeys() {
  const ecdh = createECDH("prime256v1")
  ecdh.generateKeys()
  return {
    p256dh: ecdh.getPublicKey(null, "uncompressed").toString("base64url"),
    auth: randomBytes(16).toString("base64url"),
  }
}

function vapid(wantShortKey = false) {
  // Fresh keys until the scalar encoding has the requested length. A leading zero byte gives 42 characters.
  for (let attempt = 0; attempt < 5000; attempt += 1) {
    const ecdh = createECDH("prime256v1")
    ecdh.generateKeys()
    const privateKey = ecdh.getPrivateKey().toString("base64url")
    if (wantShortKey ? privateKey.length === 42 : privateKey.length === 43) {
      return {
        publicKey: ecdh.getPublicKey(null, "uncompressed").toString("base64url"),
        privateKey,
      }
    }
  }
  throw new Error("No key of the requested length.")
}

const endpointFor = () => "https://fcm.googleapis.com/fcm/send/" + randomUUID()

async function setup(t) {
  const db = await freshDatabase()
  t.after(() => db.close())
  return db
}

test("push subscriptions are scoped to the signed-in profile", async (t) => {
  const db = await setup(t)
  const rows = async (sql, args = []) => (await db.query(sql, args)).rows
  const value = async (sql, args) => Object.values((await rows(sql, args))[0] ?? {})[0]

  const [owner, other, deleted] = Array.from({ length: 3 }, randomUUID)
  await rows(
    `INSERT INTO equista.profiles (id, display_name, role) VALUES
      ($1,'Owner','Reporter'), ($2,'Other','Reporter')`,
    [owner, other]
  )
  await rows(
    `INSERT INTO equista.profiles (id, display_name, role, deleted_at)
     VALUES ($1,'Deleted user','Reporter', now())`,
    [deleted]
  )

  const endpoint = endpointFor()
  const keys = subscriberKeys()
  assert.equal(
    await value("SELECT equista.save_push_subscription($1,$2,$3,$4) AS result", [
      owner, endpoint, keys.p256dh, keys.auth,
    ]),
    "saved"
  )
  await assert.rejects(
    db.query("SELECT equista.save_push_subscription($1,$2,$3,$4)", [
      owner, "http://fcm.googleapis.com/x", keys.p256dh, keys.auth,
    ]),
    /check constraint/
  )
  assert.equal(
    await value("SELECT equista.save_push_subscription($1,$2,$3,$4) AS result", [
      deleted, endpointFor(), keys.p256dh, keys.auth,
    ]),
    "unavailable"
  )

  // Another profile cannot remove the owner's endpoint.
  assert.equal(
    await value("SELECT equista.delete_push_subscription($1,$2) AS removed", [other, endpoint]),
    false
  )
  assert.equal(
    (await rows("SELECT count(*)::int AS n FROM equista.push_subscriptions WHERE endpoint = $1", [endpoint]))[0].n,
    1
  )

  // Signing in on the same browser moves the endpoint to the new profile.
  assert.equal(
    await value("SELECT equista.save_push_subscription($1,$2,$3,$4) AS result", [
      other, endpoint, keys.p256dh, keys.auth,
    ]),
    "saved"
  )
  assert.equal(
    await value("SELECT equista.delete_push_subscription($1,$2) AS removed", [owner, endpoint]),
    false
  )
  assert.equal(
    await value("SELECT equista.delete_push_subscription($1,$2) AS removed", [other, endpoint]),
    true
  )
})

test("each profile keeps at most ten push endpoints", async (t) => {
  const db = await setup(t)
  const profile = randomUUID()
  await db.query(
    "INSERT INTO equista.profiles (id, display_name, role) VALUES ($1,'Busy','Reporter')",
    [profile]
  )
  const keys = subscriberKeys()
  const results = []
  for (let index = 0; index < 11; index += 1) {
    const { rows } = await db.query(
      "SELECT equista.save_push_subscription($1,$2,$3,$4) AS result",
      [profile, endpointFor(), keys.p256dh, keys.auth]
    )
    results.push(rows[0].result)
  }
  assert.equal(results.filter((result) => result === "saved").length, 10)
  assert.equal(results.at(-1), "limit")
})

test("delivery is idempotent, leases are exclusive and payloads stay generic", async (t) => {
  const db = await setup(t)
  const profile = randomUUID()
  await db.query(
    "INSERT INTO equista.profiles (id, display_name, role) VALUES ($1,'Reporter','Reporter')",
    [profile]
  )
  const keys = subscriberKeys()
  const endpoint = endpointFor()
  await db.query("SELECT equista.save_push_subscription($1,$2,$3,$4) AS result", [
    profile, endpoint, keys.p256dh, keys.auth,
  ])

  const privateBody = "Private Claim Detail claimant@student.nibm.lk"
  await db.query(
    "SELECT equista.create_notification($1,'claim_approved','Claim approved',$2,$3,'key-1')",
    [profile, privateBody, "/workspace/claims/" + randomUUID()]
  )

  const config = pushConfigFromEnv({
    VAPID_PUBLIC_KEY: vapid().publicKey,
    VAPID_PRIVATE_KEY: "A".repeat(43),
    VAPID_SUBJECT: "mailto:ops@nibm.lk",
  })
  assert.ok(config)

  const lease = () => leaseRows(db)
  const finish = (item, result) => finishRow(db, item, result)
  const sent = []
  const send = async (subscription, payload) => {
    sent.push({ subscription, payload })
    return "sent"
  }

  assert.deepEqual(await runPushDeliveries({ config, lease, finish, send }), {
    enabled: true, sent: 1, retry: 0, failed: 0, gone: 0, lost: 0,
  })
  assert.equal(sent.length, 1)
  assert.equal(sent[0].subscription.endpoint, endpoint)
  assert.deepEqual(JSON.parse(sent[0].payload), {
    title: "Claim approved",
    url: "/workspace/inbox",
  })
  assert.ok(!sent[0].payload.includes("Private"))
  assert.ok(!sent[0].payload.includes("nibm.lk"))

  // A second run has nothing left to send.
  await runPushDeliveries({ config, lease, finish, send })
  assert.equal(sent.length, 1)
  const [delivery] = (
    await db.query("SELECT delivered_at IS NOT NULL AS done FROM equista.notification_deliveries WHERE channel = 'push'")
  ).rows
  assert.equal(delivery.done, true)
})

test("leases block duplicate sends and transient failures back off", async (t) => {
  const db = await setup(t)
  const profile = randomUUID()
  await db.query(
    "INSERT INTO equista.profiles (id, display_name, role) VALUES ($1,'Retry','Reporter')",
    [profile]
  )
  const keys = subscriberKeys()
  await db.query("SELECT equista.save_push_subscription($1,$2,$3,$4)", [
    profile, endpointFor(), keys.p256dh, keys.auth,
  ])
  await db.query(
    "SELECT equista.create_notification($1,'claim_submitted','New claim','Body',$2,'key-retry')",
    [profile, "/workspace/claims/" + randomUUID()]
  )
  const config = pushConfigFromEnv({
    VAPID_PUBLIC_KEY: vapid().publicKey,
    VAPID_PRIVATE_KEY: "A".repeat(43),
    VAPID_SUBJECT: "mailto:ops@nibm.lk",
  })
  const lease = () => leaseRows(db)
  const finish = (item, result) => finishRow(db, item, result)

  // While a lease is held, a second lease returns nothing.
  const [held] = await leaseRows(db)
  assert.ok(held)
  assert.deepEqual(await leaseRows(db), [])
  assert.equal(await finishRow(db, held, "retry"), true)

  // Backoff keeps the delivery out of the next run.
  let calls = 0
  const send = async () => {
    calls += 1
    return "retry"
  }
  assert.equal((await runPushDeliveries({ config, lease, finish, send })).lost, 0)
  assert.equal(calls, 0)

  // Once the backoff window passes, the delivery is retried and counted.
  await db.query("UPDATE equista.notification_deliveries SET next_attempt_at = now() - interval '1 second' WHERE channel = 'push'")
  const counts = await runPushDeliveries({ config, lease, finish, send })
  assert.equal(calls, 1)
  assert.equal(counts.retry, 1)
  const [row] = (
    await db.query("SELECT attempts, delivered_at FROM equista.notification_deliveries WHERE channel = 'push'")
  ).rows
  assert.equal(row.attempts, 2)
  assert.equal(row.delivered_at, null)
})

test("a late daily run still sends yesterday's push once and leaves very old ones", async (t) => {
  const db = await setup(t)
  const profile = randomUUID()
  await db.query("INSERT INTO equista.profiles (id, display_name, role) VALUES ($1,'Daily','Reporter')", [profile])
  const keys = subscriberKeys()
  await db.query("SELECT equista.save_push_subscription($1,$2,$3,$4)", [profile, endpointFor(), keys.p256dh, keys.auth])
  await db.query("UPDATE equista.push_subscriptions SET created_at = now() - interval '30 days'")
  for (const hours of [24, 49, 73]) {
    await db.query(
      "SELECT equista.create_notification($1,'claim_approved',$2,'Body','/workspace/inbox',$2)",
      [profile, hours + " hours"]
    )
    await db.query("UPDATE equista.notifications SET created_at = now() - make_interval(hours => $1) WHERE title = $2", [hours, hours + " hours"])
  }
  const leased = await leaseRows(db)
  assert.deepEqual(leased.map(({ title }) => title).sort(), ["24 hours", "49 hours"])
  for (const item of leased) assert.equal(await finishRow(db, item, "sent"), true)
  assert.deepEqual(await leaseRows(db), [])
})

test("a stale lease cannot mark a delivery and a 410 removes the subscription", async (t) => {
  const db = await setup(t)
  const profile = randomUUID()
  await db.query(
    "INSERT INTO equista.profiles (id, display_name, role) VALUES ($1,'Gone','Reporter')",
    [profile]
  )
  const keys = subscriberKeys()
  await db.query("SELECT equista.save_push_subscription($1,$2,$3,$4)", [
    profile, endpointFor(), keys.p256dh, keys.auth,
  ])
  await db.query(
    "SELECT equista.create_notification($1,'report_hidden','Report hidden','Body',$2,'key-gone')",
    [profile, "/workspace/reports/" + randomUUID()]
  )
  const [item] = await leaseRows(db)
  const stale = { ...item, leaseToken: randomUUID() }
  assert.equal(await finishRow(db, stale, "sent"), false)

  const config = pushConfigFromEnv({
    VAPID_PUBLIC_KEY: vapid().publicKey,
    VAPID_PRIVATE_KEY: "A".repeat(43),
    VAPID_SUBJECT: "mailto:ops@nibm.lk",
  })
  // The lease taken above is still held. Expire it so the real lease path runs.
  await db.query("UPDATE equista.notification_deliveries SET lease_until = now() - interval '1 second' WHERE channel = 'push'")
  const counts = await runPushDeliveries({
    config,
    lease: () => leaseRows(db),
    finish: (lease, result) => finishRow(db, lease, result),
    send: async () => "gone",
  })
  assert.equal(counts.gone, 1)
  const subscriptions = await db.query("SELECT count(*)::int AS n FROM equista.push_subscriptions")
  const deliveries = await db.query("SELECT count(*)::int AS n FROM equista.notification_deliveries WHERE channel = 'push'")
  assert.equal(subscriptions.rows[0].n, 0)
  assert.equal(deliveries.rows[0].n, 0)
})

test("soft-deleting a profile removes its push endpoints", async (t) => {
  const db = await setup(t)
  const profile = randomUUID()
  await db.query(
    "INSERT INTO equista.profiles (id, display_name, role) VALUES ($1,'Leaving','Reporter')",
    [profile]
  )
  const keys = subscriberKeys()
  await db.query("SELECT equista.save_push_subscription($1,$2,$3,$4)", [
    profile, endpointFor(), keys.p256dh, keys.auth,
  ])
  await db.query(
    "UPDATE equista.profiles SET display_name = 'Deleted user', deleted_at = now() WHERE id = $1",
    [profile]
  )
  const { rows } = await db.query("SELECT count(*)::int AS n FROM equista.push_subscriptions")
  assert.equal(rows[0].n, 0)
})

async function leaseRows(db) {
  const { rows } = await db.query("SELECT * FROM equista.lease_push_deliveries()")
  return rows.map((row) => ({
    notificationId: row.out_notification_id,
    subscriptionId: row.out_subscription_id,
    leaseToken: row.out_lease_token,
    endpoint: row.out_endpoint,
    p256dh: row.out_p256dh,
    auth: row.out_auth,
    title: row.out_title,
  }))
}

async function finishRow(db, item, result) {
  const { rows } = await db.query(
    "SELECT equista.finish_notification_push($1,$2,$3,$4) AS finished",
    [item.notificationId, item.subscriptionId, item.leaseToken, result]
  )
  return rows[0].finished === true
}
