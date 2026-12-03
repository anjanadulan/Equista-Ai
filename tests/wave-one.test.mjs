import assert from "node:assert/strict"
import test from "node:test"
import { createFixtureGateway } from "./fixtures/prototype/gateway.ts"

async function scenario() {
  const demo = createFixtureGateway(undefined, 0)
  const act = (command) => demo.execute(command)
  const signIn = (id) => act({ type: "persona", id })
  await signIn("reporter")
  const { id: lostId } = await act({
    type: "save-report",
    input: {
      kind: "Lost",
      title: "Blue water bottle",
      categoryId: "bottles",
      zoneId: "library",
      eventAt: "2026-11-24T10:00",
      summary: "A blue bottle.",
      details: "Private mark under the cap",
    },
  })
  const { id: claimId } = await act({
    type: "submit-claim",
    foundId: "found-bottle",
    lostId,
    evidence: "Private mark under the cap",
  })
  return { demo, act, signIn, lostId, claimId }
}

test("search is safe and private records are enforced by actor", async () => {
  const { demo, act, signIn, lostId, claimId } = await scenario()
  const view = await demo.getWorkspace()
  const listing = view.listings.find(({ id }) => id === lostId)
  assert.ok(listing)
  assert.equal("details" in listing, false)
  assert.equal("ownerId" in listing, false)
  assert.equal("photoName" in listing, false)
  assert.equal(view.candidates[0].listing.id, "found-bottle")
  assert.ok(view.inbox.some(({ href }) => href.includes("/matches/")))
  await signIn("finder")
  const finder = await demo.getWorkspace()
  assert.equal(
    finder.reports.some(({ id }) => id === lostId),
    false
  )
  assert.equal(
    finder.claims.some(({ id }) => id === claimId),
    false
  )
  await assert.rejects(act({ type: "withdraw", id: claimId }), {
    code: "forbidden",
  })
  await assert.rejects(
    act({
      type: "decide",
      id: claimId,
      decision: "Approved",
      reason: "Verified",
    }),
    { code: "forbidden" }
  )
  await signIn("admin")
  assert.deepEqual((await demo.getWorkspace()).claims, [])
})

test("approval is exclusive, revocable, and locks ordinary report changes", async () => {
  const { act, signIn, lostId, claimId } = await scenario()
  await act({
    type: "register",
    name: "Sample Claimant",
    email: "sample@example.test",
    passphrase: "equista-demo",
  })
  const { id: otherId } = await act({
    type: "submit-claim",
    foundId: "found-bottle",
    evidence: "Another private identifying detail",
  })
  await signIn("custodian")
  const decide = (id, decision) =>
    act({
      type: "decide",
      id,
      decision,
      reason: "Reviewed the ownership details",
    })
  await decide(claimId, "Approved")
  await assert.rejects(decide(otherId, "Approved"), { code: "conflict" })
  await signIn("reporter")
  await assert.rejects(
    act({ type: "close-report", id: lostId, status: "Closed" }),
    { code: "conflict" }
  )
  await signIn("custodian")
  await decide(claimId, "Rejected")
  await decide(otherId, "Approved")
})

test("incomplete handover can retry, completed handover is final and rewards finder once", async () => {
  const { demo, act, signIn, lostId, claimId } = await scenario()
  await signIn("custodian")
  await act({
    type: "decide",
    id: claimId,
    decision: "Approved",
    reason: "Mark confirmed",
  })
  const handover = (outcome) =>
    act({
      type: "handover",
      id: claimId,
      outcome,
      at: "2026-11-25T15:00",
      note: "Campus desk",
    })
  await handover("Incomplete")
  await signIn("finder")
  assert.equal((await demo.getWorkspace()).rewards.points, 0)
  await signIn("custodian")
  const { workspace } = await handover("Completed")
  assert.equal(
    workspace.claims.find(({ id }) => id === claimId).status,
    "Handed over"
  )
  assert.equal(
    workspace.reports.find(({ id }) => id === lostId).status,
    "Closed"
  )
  await assert.rejects(handover("Completed"), { code: "conflict" })
  await signIn("finder")
  const finder = await demo.getWorkspace()
  assert.equal(finder.rewards.points, 100)
  assert.deepEqual(finder.rewards.badges, ["First Return"])
  assert.equal(finder.rewards.history.length, 1)
  assert.ok(finder.inbox.some(({ title }) => title === "You earned 100 points"))
})

test("taxonomy retirement preserves historical reports and prevents new assignments", async () => {
  const { demo, act, signIn, lostId } = await scenario()
  await signIn("admin")
  await act({ type: "retire-taxonomy", taxonomy: "categories", id: "bottles" })
  assert.ok(
    (await demo.getWorkspace()).audit.some(
      ({ targetId }) => targetId === "bottles"
    )
  )
  await signIn("reporter")
  const view = await demo.getWorkspace()
  assert.equal(view.categories.find(({ id }) => id === "bottles").active, false)
  assert.equal(
    view.reports.find(({ id }) => id === lostId).categoryId,
    "bottles"
  )
  const input = { ...view.reports[0], title: "Updated blue bottle" }
  await act({ type: "save-report", id: lostId, input })
  await assert.rejects(act({ type: "save-report", input }), { code: "invalid" })
})

test("one-shot failures are retryable and do not duplicate state", async () => {
  const { demo, act } = await scenario()
  const before = await demo.getWorkspace()
  demo.failNextRequest()
  await assert.rejects(act({ type: "read-inbox", id: before.inbox[0].id }), {
    code: "failed",
  })
  assert.equal((await demo.getWorkspace()).inbox[0].read, false)
  const { workspace } = await act({
    type: "read-inbox",
    id: before.inbox[0].id,
  })
  assert.equal(workspace.inbox[0].read, true)
})

test("dates must exist in the calendar", async () => {
  const { demo, act, lostId } = await scenario()
  const input = (await demo.getWorkspace()).reports.find(
    ({ id }) => id === lostId
  )
  for (const eventAt of ["2026-02-30T10:00", "2026-01-01T24:00"]) {
    await assert.rejects(
      act({ type: "save-report", id: lostId, input: { ...input, eventAt } }),
      { code: "invalid" }
    )
  }
})

test("completed handover resolves competing pending claims without revealing evidence in audit", async () => {
  const { demo, act, signIn, claimId } = await scenario()
  await act({
    type: "register",
    name: "Second Reporter",
    email: "second@example.test",
    passphrase: "equista-demo",
  })
  const { id: otherId } = await act({
    type: "submit-claim",
    foundId: "found-bottle",
    evidence: "Sensitive competing evidence",
  })
  await signIn("custodian")
  await act({
    type: "decide",
    id: claimId,
    decision: "Approved",
    reason: "Item verified",
  })
  const { workspace } = await act({
    type: "handover",
    id: claimId,
    outcome: "Completed",
    at: "2026-11-25T15:00",
    note: "",
  })
  assert.equal(
    workspace.claims.find(({ id }) => id === otherId).status,
    "Rejected"
  )
  await signIn("admin")
  const { audit } = await demo.getWorkspace()
  assert.ok(
    audit.some(
      ({ action, targetId }) =>
        action === "Resolved a competing claim" && targetId === otherId
    )
  )
  assert.equal(
    JSON.stringify(audit).includes("Sensitive competing evidence"),
    false
  )
})
