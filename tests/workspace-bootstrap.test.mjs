import assert from "node:assert/strict"
import { randomUUID } from "node:crypto"
import test from "node:test"
import { bootstrapFirstAdmin, checkFixtureTarget, checkOperatorTarget } from "../db/first-admin.mjs"
import { freshDatabase } from "./db-fixture.mjs"

test("fixtures require an explicitly disposable target and refuse production", () => {
  const vars = { DATABASE_URL_UNPOOLED: "postgres://test.invalid/isolated", EQUISTA_FIXTURE_DATABASE_HOST: "test.invalid", EQUISTA_ALLOW_FIXTURES: "disposable" }
  assert.doesNotThrow(() => checkFixtureTarget(vars))
  for (const invalid of [{ NODE_ENV: "production" }, { VERCEL_ENV: "production" }, { NEON_BRANCH: "Production" }, { NEON_BRANCH: "main" }, { EQUISTA_ALLOW_FIXTURES: "" }, { EQUISTA_FIXTURE_DATABASE_HOST: "different.invalid" }])
    assert.throws(() => checkFixtureTarget({ ...vars, ...invalid }))
  assert.throws(() => checkOperatorTarget(vars, "EQUISTA_BOOTSTRAP_DATABASE_HOST"))
})

test("first administrator requires an existing verified campus profile and cannot add sample data or reopen setup", async (t) => {
  const db = await freshDatabase()
  t.after(() => db.close())
  const user = randomUUID()
  const mail = "approved-student@student.nibm.lk"
  const run = (email) => db.transaction(tx => bootstrapFirstAdmin(tx, email))
  await assert.rejects(run("someone@example.org"), /campus mailbox/)
  await assert.rejects(run("approved-staff@nibm.lk"), /already be verified/)
  await assert.rejects(run(mail), /already be verified/)
  await db.query('INSERT INTO neon_auth."user" VALUES ($1,$2,false)',[user,mail])
  await assert.rejects(run(mail), /already be verified/)
  await db.query("INSERT INTO equista.profiles(id,display_name) VALUES ($1,'Synthetic first admin')",[user])
  await assert.rejects(run(mail), /already be verified/)
  await db.query('UPDATE neon_auth."user" SET "emailVerified" = true WHERE id = $1',[user])
  await run(mail)
  assert.deepEqual((await db.query("SELECT role FROM equista.profiles")).rows,[{role:"Administrator"}])
  assert.deepEqual((await db.query("SELECT count(*)::int AS n FROM equista.reports")).rows,[{n:0}])
  assert.deepEqual((await db.query("SELECT actor_id,action FROM equista.audit_events")).rows,[{actor_id:null,action:"role_changed"}])
  await assert.rejects(run(mail), /already been completed/)
  await db.query("UPDATE equista.profiles SET role='Reporter' WHERE id=$1",[user])
  await assert.rejects(run(mail), /already been completed/)
})
