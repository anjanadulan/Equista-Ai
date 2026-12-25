import assert from "node:assert/strict"
import test from "node:test"
import {
  RATE_LIMIT_POLICIES,
  rateLimitBucket,
  rateLimitMessage,
  retryAfterSeconds,
} from "../lib/rate-limit-policy.ts"

test("policy map matches the agreed limits", () => {
  const summary = Object.fromEntries(
    Object.entries(RATE_LIMIT_POLICIES).map(([action, rules]) => [
      action,
      rules.map(({ limit, seconds }) => `${limit}/${seconds}s`),
    ])
  )
  assert.deepEqual(summary, {
    report_create: ["10/3600s"],
    report_update: ["30/3600s"],
    photo_upload: ["20/3600s"],
    claim_submit: ["5/3600s", "15/86400s"],
    claim_withdraw: ["10/3600s"],
    ownership_details: ["30/3600s"],
    return_thanks: ["10/3600s"],
    watch_save: ["20/3600s"],
    staff_decision: ["120/3600s"],
    photo_search: ["10/3600s"],
    photo_assist: ["20/3600s"],
    tag_create: ["20/86400s"],
    tag_found_report: ["10/3600s"],
    desk_custody: ["120/3600s"],
    handover_regenerate: ["15/3600s"],
    analytics_export: ["20/3600s"],
    data_export: ["3/3600s"],
  })
})

test("every window is at most one day, as the cleanup assumes", () => {
  for (const rules of Object.values(RATE_LIMIT_POLICIES))
    for (const rule of rules) assert.ok(rule.seconds <= 86400)
})

test("buckets differ per window so two windows of one action never share a row", () => {
  const hourly = rateLimitBucket("claim_submit", { limit: 5, seconds: 3600 })
  const daily = rateLimitBucket("claim_submit", { limit: 15, seconds: 86400 })
  assert.notEqual(hourly, daily)
})

test("retry-after counts down to the next aligned window boundary", () => {
  const hour = 3600
  // 00:59:30 UTC on an aligned hour boundary: 30 seconds remain.
  assert.equal(retryAfterSeconds(hour, Date.UTC(2026, 11, 10, 0, 59, 30)), 30)
  // Exactly on a boundary a full window remains, never zero.
  assert.equal(retryAfterSeconds(hour, Date.UTC(2026, 11, 10, 1, 0, 0)), hour)
  assert.ok(
    retryAfterSeconds(hour, Date.UTC(2026, 11, 10, 0, 59, 59, 999)) >= 1
  )
})

test("messages round up to whole minutes", () => {
  assert.equal(
    rateLimitMessage(30),
    "You've done that a lot recently. Try again in 1 minute."
  )
  assert.equal(
    rateLimitMessage(601),
    "You've done that a lot recently. Try again in 11 minutes."
  )
})
