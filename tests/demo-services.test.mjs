import assert from "node:assert/strict"
import { execFile } from "node:child_process"
import { mkdtemp, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import test, { after, before } from "node:test"
import { fileURLToPath } from "node:url"
import { promisify } from "node:util"

import { appEnvironment } from "../scripts/demo/environment.mjs"
import { startGateway } from "../scripts/demo/gateway.mjs"
import { embedText } from "../scripts/demo/model-services.mjs"
import { DEMO_PASSWORD, demoAccounts, demoId } from "../scripts/demo/accounts.mjs"
import { createDemoServices } from "../scripts/demo/services.mjs"

const run = promisify(execFile)
const root = fileURLToPath(new URL("../", import.meta.url))
let demo
let gateway
let directory
let environment
const codes = []

before(async () => {
  demo = await createDemoServices({ onCode: (email, code) => codes.push({ email, code }) })
  gateway = await startGateway(demo.services)
  directory = await mkdtemp(join(tmpdir(), "equista-demo-test-"))
  const certificatePath = join(directory, "ca.pem")
  await writeFile(certificatePath, gateway.cert)
  environment = appEnvironment({
    secrets: demo.secrets, gatewayPort: gateway.port, certificatePath,
  })
})
after(async () => {
  await gateway?.close()
  await demo?.db.close()
  if (directory) await rm(directory, { recursive: true, force: true })
})

/** Runs code with exactly the environment that `npm run demo` gives to Next.js. */
async function inApp(source) {
  const { stdout } = await run(process.execPath, ["--input-type=module", "-e", source], {
    cwd: root, env: environment, timeout: 60_000,
  })
  return JSON.parse(stdout.trim().split("\n").at(-1))
}

test("the unmodified Neon driver works against the local database", async () => {
  const result = await inApp(`
    import { neon } from "@neondatabase/serverless"
    const sql = neon(process.env.DATABASE_URL)
    const [types] = await sql\`SELECT \${true}::boolean AS yes, \${7}::int AS seven, \${null}::text AS nothing,
      \${["a", 'b "quoted"']}::text[] AS list, \${JSON.stringify({ a: [1] })}::jsonb AS json,
      \${Buffer.from([0, 255])}::bytea AS bytes, 12.50::numeric AS price, 9007199254740993::bigint AS big,
      '2026-01-02T03:04:05Z'::timestamptz AS moment\`
    types.bytes = types.bytes.toString("hex")
    const full = await neon(process.env.DATABASE_URL, { fullResults: true, arrayMode: true })\`SELECT 1 AS one\`
    const failed = await sql\`INSERT INTO equista.profiles (id, display_name) VALUES (gen_random_uuid(), '')\`
      .catch(({ name, code, constraint }) => ({ name, code, constraint }))
    const batch = await sql.transaction([sql\`SELECT count(*)::int AS n FROM equista.profiles\`, sql\`SHOW transaction_isolation\`],
      { isolationLevel: "RepeatableRead", readOnly: true })
    const readOnly = await sql.transaction([sql\`DELETE FROM equista.rate_limit_buckets\`], { readOnly: true })
      .catch(({ code }) => code)
    const wrongPassword = await neon("postgresql://demo:other@demo-db.equista.invalid/equista")\`SELECT 1\`
      .catch(({ code }) => code)
    console.log(JSON.stringify({ types, full: [full.rows, full.rowCount, full.fields[0].name], failed, batch, readOnly, wrongPassword }))
  `)
  assert.deepEqual(result.types, {
    yes: true, seven: 7, nothing: null, list: ["a", 'b "quoted"'], json: { a: [1] },
    bytes: "00ff", price: "12.50", big: "9007199254740993", moment: "2026-01-02T03:04:05.000Z",
  })
  assert.deepEqual(result.full, [[[1]], 1, "one"])
  assert.deepEqual(result.failed, {
    name: "NeonDbError", code: "23514", constraint: "profiles_display_name_check",
  })
  assert.deepEqual(result.batch, [[{ n: 6 }], [{ transaction_isolation: "repeatable read" }]])
  assert.equal(result.readOnly, "25006")
  assert.equal(result.wrongPassword, "28P01")
})

test("private photos, simulated models and email use the real client code", async () => {
  const result = await inApp(`
    import { del, get, put } from "@vercel/blob"
    import { jinaEmbedding } from "./workers/matching/providers.ts"
    import { JINA_EMBEDDING_VERSION } from "./lib/matching/model.ts"
    const key = "reports/test/photo.webp"
    const options = { access: "private", contentType: "image/webp", addRandomSuffix: false }
    const saved = await put(key, Buffer.from("bytes"), options)
    const again = await put(key, Buffer.from("other"), options).catch(() => "refused")
    const read = await get(key, { access: "private" })
    const text = await new Response(read.stream).text()
    const anonymous = await fetch(saved.url).then(({ status }) => status)
    await del(key)
    const gone = await get(key, { access: "private" })
    const vector = await jinaEmbedding(process.env.JINA_API_KEY, JINA_EMBEDDING_VERSION, { text: "Blue bottle" })
    const email = await fetch("https://api.resend.com/emails", { method: "POST", body: JSON.stringify({ to: ["a@nibm.lk"], subject: "Hi" }) })
    console.log(JSON.stringify({ path: saved.pathname, again, text, type: read.blob.contentType, anonymous, gone, size: vector.length, email: email.status }))
  `)
  assert.deepEqual(result, {
    path: "reports/test/photo.webp", again: "refused", text: "bytes", type: "image/webp",
    anonymous: 403, gone: null, size: 512, email: 200,
  })
})

test("every account signs in, and a new account needs its code", async () => {
  const call = (path, { body, cookie } = {}) =>
    demo.request("https://demo-auth.equista.invalid/equista/auth/" + path, {
      method: body ? "POST" : "GET",
      headers: cookie ? { cookie } : {},
      body: body && JSON.stringify(body),
    })
  for (const { email, name } of Object.values(demoAccounts)) {
    const signIn = await call("sign-in/email", { body: { email, password: DEMO_PASSWORD } })
    const cookie = signIn.headers.get("set-cookie").split(";")[0]
    const { user } = await (await call("get-session", { cookie })).json()
    assert.deepEqual([user.email, user.name, user.emailVerified], [email, name, true])
    await call("sign-out", { cookie, body: {} })
    assert.equal(await (await call("get-session", { cookie })).json(), null)
  }
  const wrong = await call("sign-in/email", { body: { email: "owner@student.nibm.lk", password: "nope" } })
  assert.equal(wrong.status, 401)

  const person = { email: "new@student.nibm.lk", password: "long-enough", name: "New Person" }
  assert.equal((await call("sign-up/email", { body: person })).status, 200)
  assert.equal((await call("sign-in/email", { body: person })).status, 403)
  const { code } = codes.find(({ email }) => email === person.email)
  const verify = (otp) => call("email-otp/verify-email", { body: { email: person.email, otp } })
  assert.equal((await verify(code === "000000" ? "111111" : "000000")).status, 400)
  assert.equal((await verify(code)).status, 200)
  assert.equal((await call("sign-in/email", { body: person })).status, 200)
})

test("similar items are close and different items are not", () => {
  const cosine = (a, b) => embedText(a).reduce((sum, value, index) => sum + value * embedText(b)[index], 0)
  assert.deepEqual(embedText("blue bottle"), embedText("Blue bottle"))
  assert.ok(cosine("Blue steel water bottle", "Blue metal water bottle") > 0.7)
  assert.ok(cosine("Blue steel water bottle", "Brown leather wallet") < 0.45)
})

test("the seeded story is complete and lies in the past two weeks, apart from two old desk items", async () => {
  const query = async (text, values) => (await demo.db.query(text, values)).rows
  // Matching does not run for the listing that the rules hid.
  assert.deepEqual(await query("SELECT report_id AS id, state::text FROM equista.matching_jobs WHERE state NOT IN ('complete', 'superseded')"),
    [{ id: demoId("phone-advert"), state: "paused" }])
  assert.deepEqual(
    await query("SELECT id, hidden FROM equista.listings_to_check JOIN equista.reports USING (id) ORDER BY hidden"),
    [{ id: demoId("lunchbag-lost"), hidden: false }, { id: demoId("phone-advert"), hidden: true }])

  const pairs = await query("SELECT lost_id, found_id FROM equista.match_candidates")
  const found = new Map(pairs.map(({ lost_id, found_id }) => [lost_id, found_id]))
  for (const item of ["bottle", "backpack", "umbrella", "calculator", "earbuds", "charger"])
    assert.equal(found.get(demoId(item + "-lost")), demoId(item + "-found"), item)

  const claims = await query("SELECT status::text FROM equista.claims ORDER BY status::text")
  assert.deepEqual(claims.map(({ status }) => status), ["Approved", "Handed over", "Pending", "Pending", "Rejected"])
  assert.equal((await query("SELECT * FROM equista.claims WHERE found_report_id = $1", [demoId("bottle-found")])).length, 0)

  const [range] = await query(`
    SELECT min(created_at) > now() - interval '15 days' AS recent, max(created_at) < now() AS past, count(*)::int AS n
    FROM equista.reports WHERE id <> ALL($1)`, [[demoId("cap-found"), demoId("umbrella-old")]])
  assert.deepEqual(range, { recent: true, past: true, n: 19 })
  // The item that shows an instant approval: allowed category, three questions, at the desk, nobody claims it.
  assert.deepEqual(await query(`
    SELECT category.slug, category.instant_approval AS allowed, detail_count AS questions
    FROM equista.current_reports AS report JOIN equista.categories AS category ON category.id = report.category_id
    JOIN equista.ownership_details ON report_id = report.id JOIN equista.desk_items USING (report_id)
    WHERE report.id = $1 AND NOT EXISTS (SELECT 1 FROM equista.claims WHERE found_report_id = report.id)`,
  [demoId("umbrella-desk")]), [{ slug: "umbrellas", allowed: true, questions: 3 }])
  const old = await query(`
    SELECT ended_at IS NULL AS held, equista.desk_disposal_due(received_at) AS due FROM equista.desk_items
    WHERE received_at < now() - interval '90 days' ORDER BY ended_at`)
  assert.deepEqual(old, [{ held: false, due: true }, { held: true, due: true }])
  const [notices] = await query(`
    SELECT count(DISTINCT recipient_id)::int AS people, max(created_at) < now() AS past FROM equista.notifications`)
  assert.ok(notices.people >= 4 && notices.past)
})
