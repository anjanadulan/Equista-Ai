import assert from "node:assert/strict"
import { existsSync } from "node:fs"
import test from "node:test"
import { workspaceReturnTo, signInFor } from "../lib/auth/policy.ts"

test("the retired /demo prefix is no longer routed or redirected", () => {
  assert.equal(existsSync(new URL("../app/demo", import.meta.url)), false)
  assert.equal(existsSync(new URL("../lib/workspace/legacy-route.ts", import.meta.url)), false)
  for (const old of [
    "/demo",
    "/demo/reports/abc?tag=lost%20item&page=2",
    "/demo/sign-in?next=%2Fdemo%2Frewards",
  ]) {
    assert.equal(workspaceReturnTo(old), "/workspace/dashboard")
    assert.equal(signInFor(old), "/workspace/sign-in?next=%2Fworkspace%2Fdashboard")
  }
})

test("authentication resumes only canonical, same-site authorized workspace links", () => {
  assert.equal(workspaceReturnTo("/workspace/reports/new?kind=lost"), "/workspace/reports/new?kind=lost")
  assert.equal(signInFor("/workspace/claims/abc"), "/workspace/sign-in?next=%2Fworkspace%2Fclaims%2Fabc")
  for (const suffix of ["/register", "/sign-in", "/admin/../../auth/sign-in"]) {
    assert.equal(workspaceReturnTo("/workspace" + suffix), "/workspace/dashboard")
  }
  assert.equal(workspaceReturnTo("//example.net/workspace/search"), "/workspace/dashboard")
})
