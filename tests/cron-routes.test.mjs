import assert from "node:assert/strict"
import { existsSync, readFileSync } from "node:fs"
import { createRequire } from "node:module"
import test from "node:test"
import { compileFunction } from "node:vm"
import ts from "typescript"

const require = createRequire(import.meta.url)
const root = new URL("../", import.meta.url)
const { crons } = JSON.parse(readFileSync(new URL("vercel.json", root), "utf8"))
const secret = "a-long-random-cron-secret"

function loadRoute(path, imports, env = { CRON_SECRET: secret }) {
  const source = readFileSync(new URL("app" + path + "/route.ts", root), "utf8")
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  })
  const exports = {}
  compileFunction(outputText, ["exports", "require", "process"])(
    exports,
    (id) => (Object.hasOwn(imports, id) ? imports[id] : require(id)),
    { env }
  )
  return exports
}

/** What Vercel sends: a GET with the secret as a bearer token. */
const fromVercel = (path, token = secret) =>
  new Request("https://equista.example" + path, {
    headers: {
      authorization: "Bearer " + token,
      "user-agent": "vercel-cron/1.0",
      "x-vercel-cron-schedule": crons.find((cron) => cron.path === path).schedule,
    },
  })

const notifications = "/api/cron/notifications"
const mail = (deliver, push = async () => ({ enabled: false, sent: 0 })) => ({
  "@/lib/notifications/email": { deliverNotificationEmails: deliver },
  "@/lib/notifications/push-delivery": { deliverNotificationPushes: push },
})

test("vercel.json schedules both jobs once a day, as the Hobby plan requires", () => {
  assert.deepEqual(crons.map(({ path }) => path).sort(), [notifications, "/api/cron/retention"])
  for (const { path, schedule } of crons) {
    assert.ok(existsSync(new URL("app" + path + "/route.ts", root)), path)
    // A fixed minute and hour every day. Lists, ranges and steps would run more often.
    assert.match(schedule, /^[0-5]?\d (1?\d|2[0-3]) \* \* \*$/, path)
  }
})

test("both routes accept the request Vercel sends and refuse a wrong or missing secret", async () => {
  const mocks = {
    "/api/cron/retention": {
      "@/lib/retention/run": { runRetention: async () => ({ reportsClosed: 0, blobFailures: 0 }) },
    },
    [notifications]: mail(async () => ({ enabled: false, sent: 0, retry: 0, failed: 0 })),
  }
  for (const { path } of crons) {
    const { GET } = loadRoute(path, mocks[path])
    assert.equal((await GET(fromVercel(path))).status, 200, path)
    assert.equal((await GET(fromVercel(path, "wrong"))).status, 401, path)
    assert.equal((await loadRoute(path, mocks[path], {}).GET(fromVercel(path, "undefined"))).status, 401, path)
    assert.equal((await loadRoute(path, mocks[path], {}).GET(fromVercel(path, ""))).status, 401, path)
  }
})

test("one run sends every waiting batch, and push trouble does not change the email result", async () => {
  const batches = [{ sent: 5, retry: 0 }, { sent: 1, retry: 1 }, { sent: 0, retry: 0 }]
  const { GET } = loadRoute(notifications, mail(
    async () => ({ enabled: true, failed: 0, ...batches.shift() }),
    async () => { throw new Error("push is down") }
  ))
  const response = await GET(fromVercel(notifications))
  assert.equal(response.status, 200)
  assert.deepEqual(await response.json(), { enabled: true, sent: 6, retry: 1, failed: 0, push: { error: true } })
  assert.equal(batches.length, 0)
})

test("an email failure answers 503 so the scheduler log shows it", async () => {
  const { GET } = loadRoute(notifications, mail(async () => { throw new Error("no database") }))
  assert.equal((await GET(fromVercel(notifications))).status, 503)
})
