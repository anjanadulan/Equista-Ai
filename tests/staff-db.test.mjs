import assert from "node:assert/strict"
import test from "node:test"
import { ownershipFixture } from "./ownership-fixture.mjs"

test("the activity log names public items and the list of all listings has only open reports", async (t) => {
  const { rows, load, report, admin, reviewer, finder } = await ownershipFixture(t)
  const { listAuditEvents, listAuditPeople, listModeration } = load("lib/staff/repository.ts")
  const post = (title) => report(finder, "Found", { title, details: "Secret mark", photo: false })
  const [open, hidden, closed] = [await post("Red wallet"), await post("Call me on 077"), await post("Old scarf")]
  await rows("SELECT equista.moderate_report($1,$2,true,'Phone number',1)", [reviewer, hidden])
  await rows("SELECT equista.transition_report($1,$2,1,'Cancelled')", [finder, closed])

  const ids = async (filter) => (await listModeration(reviewer, filter, 1)).reports.map(({ id }) => id).sort()
  assert.deepEqual(await ids(null), [], "no rule asked for a person")
  assert.deepEqual(await ids("all"), [open, hidden].sort())
  assert.deepEqual(await ids("visible"), [open])
  assert.deepEqual(await ids("hidden"), [hidden])
  assert.deepEqual(await ids("closed"), [closed])

  const { events } = await listAuditEvents(admin)
  const item = (id) => events.find(({ subjectId }) => subjectId === id).item
  assert.deepEqual(item(open), { id: open, title: "Red wallet", listed: true })
  assert.deepEqual(item(hidden), { id: hidden, title: null, listed: false })
  assert.deepEqual(item(closed), { id: closed, title: "Old scarf", listed: false })
  assert.doesNotMatch(JSON.stringify(events), /Secret mark|Phone number|077/)

  const only = async (filter) => (await listAuditEvents(admin, 1, 24, filter)).events
  assert.deepEqual((await only({ person: reviewer })).map(({ subjectId }) => subjectId), [hidden])
  assert.equal((await only({ subject: "report" })).length, events.length)
  assert.equal((await only({ subject: "claim" })).length, 0)
  assert.equal((await listAuditEvents(admin, 2, 2)).events[0].id, events[2].id)
  assert.deepEqual((await listAuditPeople(admin)).map(({ name }) => name), ["Finder", "Reviewer"])
  assert.deepEqual(await listAuditPeople(finder), [])
  assert.equal((await listAuditEvents(reviewer)).events.length, 0)
})
