import assert from "node:assert/strict"
import test from "node:test"
import { parseRewardsDashboard } from "../lib/rewards/model.ts"

const base = {
  enabled: true,
  points: 20,
  returns: 2,
  month: "2026-12",
  history: [],
  optedIn: true,
  alias: "Campus Owl",
  boardVisible: false,
  board: [],
  campus: { returns: 2, target: 30 },
}

const payload = {
  ...base,
  level: { key: "scout", next_key: "guardian", progress: 0, next_at: 5 },
  badges: [
    { key: "first_return", earned_at: "2026-11-01T00:00:00Z" },
    { key: "unknown", earned_at: "2026-11-01T00:00:00Z" },
  ],
  thanks_received: { count: 1, presets: { grateful: 1 } },
  owl_of_month: { alias: "Blue Owl", count: 2, profile_id: "private" },
}

test("rewards dashboard projects recognition into the typed shape without winner identity", () => {
  const parsed = parseRewardsDashboard(payload)
  assert.deepEqual(parsed.level, { key: "scout", nextKey: "guardian", progress: 0, nextAt: 5 })
  assert.deepEqual(parsed.badges, [{ key: "first_return", earnedAt: "2026-11-01T00:00:00Z" }])
  assert.deepEqual(parsed.thanksReceived, { count: 1, presets: { grateful: 1 } })
  assert.deepEqual(parsed.owlOfMonth, { alias: "Blue Owl", count: 2 })
})

test("recognition is absent for opt-outs and on the old schema; disabled payload stays private", () => {
  const optedOut = parseRewardsDashboard({ ...payload, optedIn: false })
  assert.equal(optedOut.level, undefined)
  assert.equal(optedOut.badges, undefined)
  assert.equal(optedOut.thanksReceived, undefined)
  assert.equal(optedOut.owlOfMonth, undefined)
  assert.equal(parseRewardsDashboard(base).badges, undefined)
  assert.deepEqual(parseRewardsDashboard({ ...payload, enabled: false }), { enabled: false })
})
