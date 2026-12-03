import assert from "node:assert/strict"
import test from "node:test"
import { workspaceReturnTo, signInFor } from "../lib/auth/policy.ts"
import { legacyWorkspaceRedirect } from "../lib/workspace/legacy-route.ts"

test("old workspace bookmarks keep the exact destination but never replay a mutation", () => {
  for (const method of ["GET", "HEAD"]) {
    for (const [old, expected] of [
      ["/demo", "/workspace"],
      ["/demo/reports/abc?tag=lost%20item&page=2", "/workspace/reports/abc?tag=lost%20item&page=2"],
      ["/demo/sign-in?next=%2Fdemo%2Frewards", "/workspace/sign-in?next=%2Fdemo%2Frewards"],
    ]) {
      const result = legacyWorkspaceRedirect(new Request("https://equista.invalid" + old, { method }))
      assert.equal(result.status, 308)
      assert.equal(result.headers.get("location"), expected)
      assert.equal(result.headers.get("cache-control"), "private, no-store")
    }
  }
  const response = legacyWorkspaceRedirect(new Request("https://equista.invalid/demo/reports", { method: "POST" }))
  assert.equal(response.status, 405)
  assert.equal(response.headers.get("location"), null)
})
test("authentication canonically resumes old and new, same-site authorized workspace links", () => {
  for (const prefix of ["/demo", "/workspace"]) {
    assert.equal(workspaceReturnTo(prefix + "/reports/new?kind=lost"), "/workspace/reports/new?kind=lost")
    assert.equal(signInFor(prefix + "/claims/abc"), "/workspace/sign-in?next=%2Fworkspace%2Fclaims%2Fabc")
    for (const suffix of ["/register", "/sign-in", "/admin/../../auth/sign-in"]) {
      assert.equal(workspaceReturnTo(prefix + suffix), "/workspace/dashboard")
    }
  }
  assert.equal(workspaceReturnTo("//example.net/workspace/search"), "/workspace/dashboard")
})
