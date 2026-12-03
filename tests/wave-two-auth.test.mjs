import assert from "node:assert/strict"
import test from "node:test"
import {
  campusEmail,
  hasWorkspaceRole,
  workspaceReturnTo,
} from "../lib/auth/policy.ts"
import { createFixtureGateway } from "./fixtures/prototype/gateway.ts"

test("campus email requires an exact allowed domain", () => {
  assert.equal(
    campusEmail("  Student@Student.NIBM.LK "),
    "student@student.nibm.lk"
  )
  assert.equal(campusEmail("staff@nibm.lk"), "staff@nibm.lk")
  for (const email of [
    "a@nibm.lk.evil.test",
    "a@sub.student.nibm.lk",
    "a@@nibm.lk",
    "@nibm.lk",
    "a@notnibm.lk",
  ])
    assert.equal(campusEmail(email), null)
})

test("return links preserve valid internal paths and reject redirects and auth loops", () => {
  assert.equal(
    workspaceReturnTo("/workspace/reports/new?kind=lost"),
    "/workspace/reports/new?kind=lost"
  )
  assert.equal(workspaceReturnTo("/account"), "/account")
  for (const next of [
    "https://evil.test/demo/dashboard",
    "//evil.test/demo/dashboard",
    "/\\evil.test",
    "/workspace/reports/../../auth/sign-in",
    "/workspace/sign-in",
    "/workspace/sign-in/extra",
    "/workspace/%73ign-in",
    "/workspace/register",
    "/workspace/verify-email",
    "/api/auth/sign-out",
  ])
    assert.equal(workspaceReturnTo(next), "/workspace/dashboard")
})

test("workspace roles are exclusive", () => {
  const claimant = { role: "Reporter" }
  const custodian = { role: "Custodian" }
  const admin = { role: "Administrator" }
  assert.equal(hasWorkspaceRole(null, "Reporter"), false)
  assert.equal(hasWorkspaceRole(claimant, "Custodian"), false)
  assert.equal(hasWorkspaceRole(custodian, "Custodian"), true)
  assert.equal(hasWorkspaceRole(admin, "Custodian"), false)
})

test("authenticated previews keep their assigned role and ignore old browser sessions", async () => {
  const actor = {
    id: "1",
    name: "Campus tester",
    email: "tester@nibm.lk",
    role: "Reporter",
  }
  const storage = {
    getItem() {
      assert.fail("A signed-in preview must ignore stored demo sessions.")
    },
    setItem() {
      assert.fail("Sample actions must stay in memory.")
    },
  }
  const preview = createFixtureGateway(storage, 0, actor)
  assert.equal((await preview.getWorkspace()).account.name, actor.name)
  await assert.rejects(preview.execute({ type: "persona", id: "custodian" }), {
    code: "forbidden",
  })
  await assert.rejects(preview.execute({ type: "sign-out" }), {
    code: "forbidden",
  })
  assert.equal((await preview.getWorkspace()).account.role, "Reporter")
})
