import assert from "node:assert/strict"
import { randomBytes, randomUUID } from "node:crypto"
import { readFileSync } from "node:fs"
import { createRequire } from "node:module"
import test from "node:test"
import { compileFunction } from "node:vm"
import ts from "typescript"
import { createTranslator } from "../lib/i18n/messages.ts"

const require = createRequire(import.meta.url)

function load(path, imports = {}, env = {}) {
  const source = readFileSync(new URL(path, import.meta.url), "utf8")
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  })
  const exports = {}
  compileFunction(outputText, ["exports", "require", "process"])(
    exports,
    (id) => Object.hasOwn(imports, id) ? imports[id] : require(id),
    { env }
  )
  return exports
}

test("account export route downloads decrypted evidence without storage metadata", async () => {
  const crypto = load("../lib/claims/crypto.ts")
  const ownership = load("../lib/ownership/sealed.ts", { "../claims/crypto.ts": crypto })
  const keyring = JSON.stringify({ 1: randomBytes(32).toString("base64url") })
  const sealed = crypto.sealEvidence("Only my evidence", keyring)
  const viewer = { id: randomUUID(), email: "owner@student.nibm.lk" }
  const data = {
    profile: { id: viewer.id },
    reports: [],
    claims: [{
      id: randomUUID(),
      sealed_evidence: {
        ciphertext: sealed.ciphertext.toString("hex"),
        nonce: sealed.nonce.toString("hex"),
        key_version: sealed.keyVersion,
      },
    }],
    notifications: [],
    match_alerts: [],
    reward_ledger: [],
    ownership: { hidden_details: [], claim_answers: [] },
  }
  const accountExport = load("../lib/account/export.ts", {
    "server-only": {},
    "@/lib/claims/crypto": crypto,
    "@/lib/ownership/sealed": ownership,
    "@/lib/account/repository": {
      exportAccountData: async (actor) => {
        assert.equal(actor, viewer.id)
        return data
      },
    },
  }, { CLAIM_EVIDENCE_KEYS: keyring })
  let current = { status: "eligible", viewer }
  let limited = false
  const route = load("../app/api/account/export/route.ts", {
    "@/lib/account/export": accountExport,
    "@/lib/auth/viewer": { readViewer: async () => current },
    "@/lib/i18n/server": { getTranslator: async () => createTranslator("en") },
    "@/lib/rate-limit": {
      consumeRateLimit: async (actor, action) => {
        assert.equal(actor, viewer.id)
        assert.equal(action, "data_export")
        return limited ? { ok: false, retryAfterSeconds: 120 } : { ok: true }
      },
    },
  })
  const response = await route.GET()
  assert.equal(response.status, 200)
  assert.equal(response.headers.get("Cache-Control"), "private, no-store")
  assert.equal(response.headers.get("Content-Disposition"), 'attachment; filename="equista-account.json"')
  const body = await response.json()
  assert.equal(body.profile.email, viewer.email)
  assert.deepEqual(body.claims, [{ id: data.claims[0].id, evidence: "Only my evidence", answers: [] }])
  assert.equal("ownership" in body, false)
  limited = true
  const blocked = await route.GET()
  assert.equal(blocked.status, 429)
  assert.equal(blocked.headers.get("Retry-After"), "120")
  assert.equal(await blocked.text(), "Too many exports. Try again later.")
  limited = false
  current = { status: "signed-out", viewer: null }
  assert.equal((await route.GET()).status, 401)
  current = { status: "ineligible", viewer: null }
  assert.equal((await route.GET()).status, 403)
})

test("retention route checks its bearer secret before running jobs", async () => {
  let runs = 0
  const runRetention = async () => {
    runs++
    return { reportsClosed: 2, remindersSent: 0, photosMarked: 1, blobsDeleted: 0, blobFailures: 1 }
  }
  const { GET } = load("../app/api/cron/retention/route.ts", {
    "@/lib/retention/run": { runRetention },
  }, { CRON_SECRET: "test-secret" })
  const request = (authorization) => new Request("https://example.test/api/cron/retention", {
    headers: { authorization },
  })
  assert.equal((await GET(request("Bearer different"))).status, 401)
  assert.equal(runs, 0)
  const response = await GET(request("Bearer test-secret"))
  assert.equal(response.status, 503)
  assert.equal((await response.json()).blobFailures, 1)
  assert.equal(runs, 1)
})
