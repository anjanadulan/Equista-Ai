import assert from "node:assert/strict"
import test from "node:test"

import { authErrorKey } from "../components/auth/auth-error.ts"
import {
  campusEmail,
  hasWorkspaceRole,
  workspaceReturnTo,
} from "../lib/auth/policy.ts"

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
    "https://evil.test/workspace/dashboard",
    "//evil.test/workspace/dashboard",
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

test("reporter access is shared and staff permissions require the assigned role", () => {
  const claimant = { role: "Reporter" }
  const custodian = { role: "Custodian" }
  const admin = { role: "Administrator" }
  for (const actor of [claimant, custodian, admin]) {
    assert.equal(hasWorkspaceRole(actor, "Reporter"), true)
  }
  assert.equal(hasWorkspaceRole(null, "Reporter"), false)
  assert.equal(hasWorkspaceRole(claimant, "Custodian"), false)
  assert.equal(hasWorkspaceRole(custodian, "Custodian"), true)
  assert.equal(hasWorkspaceRole(admin, "Custodian"), false)
  assert.equal(hasWorkspaceRole(claimant, "Administrator"), false)
  assert.equal(hasWorkspaceRole(custodian, "Administrator"), false)
  assert.equal(hasWorkspaceRole(admin, "Administrator"), true)
})

test("sign-in problems get a translated text in both spellings of the service", () => {
  for (const code of ["INVALID_EMAIL_OR_PASSWORD", "invalid_credentials"])
    assert.equal(authErrorKey({ code, status: 401 }, "account.signInFailedTryAgain"), "account.wrongEmailOrPassword")
  assert.equal(authErrorKey({ code: "over_request_rate_limit", status: 429 }, "account.signInFailedTryAgain"), "account.tooManyTries")
  assert.equal(authErrorKey({ status: 400 }, "account.signInFailedTryAgain"), "account.signInFailedTryAgain")
})
