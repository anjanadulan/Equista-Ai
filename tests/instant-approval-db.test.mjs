import assert from "node:assert/strict"
import { randomUUID } from "node:crypto"
import test from "node:test"

import { createTranslator } from "../lib/i18n/messages.ts"
import { INSTANT_RULE, namesValuable, provesInstantly } from "../lib/ownership/instant.ts"
import { form, ownershipFixture, Redirect } from "./ownership-fixture.mjs"

const questions = {
  "kind:0": "color", "question:0": "What colour is the thread?", "answer:0": "Red",
  "kind:1": "number", "question:1": "How many dents are there?", "answer:1": "3",
  "kind:2": "text", "question:2": "What is drawn inside the lid?", "answer:2": "dragon",
}
const right = ["red", "3", "dragon"]
const listing = { title: "Blue bottle", summary: "Found near the stairs" }
const { t: en } = createTranslator("en")

async function setup(t) {
  const f = await ownershipFixture(t)
  const actions = f.load("app/workspace/(workspace)/claim-actions.ts")
  const claims = f.load("lib/claims/repository.ts")
  const { saveHiddenDetails } = f.load("app/workspace/(workspace)/(reporter)/reports/ownership-actions.ts")
  const friend = randomUUID()
  await f.rows("INSERT INTO equista.profiles (id, display_name) VALUES ($1, 'Friend')", [friend])
  await f.db.exec(`INSERT INTO neon_auth."user" SELECT id, id || '@student.nibm.lk', true FROM equista.profiles;
    UPDATE equista.settings SET rewards_enabled = true;`)
  const people = { ...f, friend }
  const signIn = (name) => {
    f.signIn(name)
    f.session.viewer.id = people[name]
  }
  const allow = (allowed) => f.rows("UPDATE equista.categories SET instant_approval = $2 WHERE id = $1", [f.category, allowed])
  await allow(true)

  const item = async (text = {}, fields = questions) => {
    const id = await f.report(f.finder, "Found", { ...listing, ...text })
    signIn("finder")
    assert.deepEqual(await saveHiddenDetails({}, form({ reportId: id, stamp: "", ...fields })), { saved: true })
    return id
  }
  /** Sends a claim through the real action. An answer of null means "I'm not sure". */
  const submit = async (name, foundId, answers = right, fields = {}) => {
    signIn(name)
    const entry = await claims.getClaimEntry(people[name], { foundId, sourceId: null, candidateId: null })
    assert.ok(entry, "the item can be claimed")
    const id = randomUUID()
    const given = entry.questions.map((question, index) =>
      answers[index] === null ? ["unsure:" + question.id, "on"] : ["answer:" + question.id, answers[index]])
    await assert.rejects(actions.submitClaim({}, form({ id, foundId, ...Object.fromEntries(given), ...fields })), Redirect)
    return id
  }
  const status = (id) => f.value("SELECT status FROM equista.claims WHERE id = $1", [id])
  const state = (id) => f.value("SELECT equista.claim_instant_state($1)", [id])
  /** A claim that could be approved at once, before anybody tried. */
  const waiting = async (name = "owner", found = null, answers = right, fields = {}) => {
    found ??= await item()
    await allow(false)
    const id = await submit(name, found, answers, fields)
    await allow(true)
    return { id, found }
  }
  const key = Buffer.from(f.env.HANDOVER_CODE_KEY, "base64url")
  const approve = (id, { actor = f.owner, revision = 1, rule = INSTANT_RULE, code = key } = {}) =>
    f.value("SELECT equista.approve_claim_instantly($1,$2,$3,$4,$5)", [actor, id, revision, rule, code])
  const confirm = (id, actor = f.reviewer) => f.value("SELECT equista.confirm_claim_approval($1,$2)", [actor, id])
  const pin = async (id, actor) =>
    (await f.rows("SELECT pin FROM equista.desk_handover_code_for_claimant($1,$2,$3)", [actor, id, key]))[0]?.pin
  const handover = async (id, claimant, { actor = f.reviewer, outcome = "Completed" } = {}) =>
    f.value("SELECT equista.record_handover($1,$2,$3,$4,now(),$5,$6,$7)",
      [actor, id, randomUUID(), outcome, outcome === "Incomplete" ? "Later" : null, await pin(id, claimant), key])
  const unread = (kind) => f.rows(
    "SELECT recipient_id AS who, href FROM equista.notifications WHERE kind = $1 ORDER BY href, recipient_id", [kind])
  const counts = async () => {
    const { pending, approved } = await claims.getReviewCounts(f.reviewer)
    return [pending, approved]
  }
  return { ...people, counts, signIn, actions, claims, allow, item, submit, status, state, waiting, approve, confirm, pin, handover, key, unread }
}

test("the rule for the answers and the words that keep an item with staff", () => {
  const answer = (verdict, bits = 3, offers = 1) => ({ verdict, bits, offers })
  const passes = (answers, attempt = 1) => provesInstantly({ attempt, answers })
  assert.equal(passes([answer("hidden"), answer("prior"), answer("hidden")]), true)
  assert.equal(passes([answer("hidden"), answer("hidden")]), false, "two answers are too few")
  assert.equal(passes([answer("hidden"), answer("hidden"), answer("hidden")], 2), false, "a second try")
  assert.equal(passes([answer("hidden", 0.85), answer("hidden"), answer("hidden")]), false, "easy to guess")
  assert.equal(passes([answer("hidden", 3, 2), answer("hidden"), answer("hidden")]), false, "two things in one answer")
  for (const verdict of ["wrong", "compare", "public", "unsure"])
    assert.equal(passes([answer("hidden"), answer("hidden"), answer("hidden"), answer(verdict, 0)]), false, verdict)

  for (const text of ["Bottle with house keys", "මගේ දුරකථනය", "பணப்பை", "Blue pouch with a gold bracelet",
    "Student ID inside", "Some money", "laptop eka", "jewellery box", "ආභරණ", "நகை", "ගෙදර යතුර",
    "An ID holder is clipped to it", "ID tag", "coins", "5000 rupees inside", "Rs. 5000 note", "Rs5000", "රුපියල් 5000", "காசும்", "ரூபாய்",
    "kaasu", "raththaran", "SIM card"])
    assert.equal(namesValuable([text]), true, text)
  assert.equal(namesValuable(["Blue bottle", "Red umbrella with a wooden handle", "Green notebook and two pens", "Which letters are under the base?"]), false)
})

test("a clear claim is approved at once and nobody's evidence is written down", async (t) => {
  const f = await setup(t)
  const found = await f.item()
  const id = await f.submit("owner", found)
  assert.equal(await f.status(id), "Approved")
  assert.equal(await f.state(id), "open")
  assert.match(await f.pin(id, f.owner), /^\d{6}$/)

  const [row] = await f.rows("SELECT rule_version, confirmed_by, linked_lost_verified AS verified FROM equista.instant_approvals JOIN equista.claims ON id = claim_id")
  assert.deepEqual(row, { rule_version: INSTANT_RULE, confirmed_by: null, verified: false })
  const events = await f.rows("SELECT actor_id, action, outcome FROM equista.audit_events WHERE subject_id = $1 ORDER BY id", [id])
  assert.deepEqual(events.slice(1), [
    { actor_id: null, action: "claim_status_changed", outcome: { from: "Pending", to: "Approved", linked_lost_verified: false } },
    { actor_id: null, action: "claim_approved_automatically", outcome: { rules: INSTANT_RULE } },
  ])
  assert.doesNotMatch(JSON.stringify(events), /dragon/)

  assert.deepEqual((await f.unread("claim_submitted")).map(({ who }) => who), [f.finder], "no custodian waits for it")
  assert.deepEqual((await f.unread("claim_approved_wait")).map(({ who }) => who), [f.owner])
  assert.deepEqual((await f.unread("item_wanted")).map(({ who }) => who), [f.finder])

  const mine = await f.claims.getClaimDetail(f.owner, id, "Reporter")
  assert.equal(mine.instant, "open")
  assert.equal(mine.assessment, null)
  const staff = await f.claims.listClaims(f.reviewer, "Custodian", { status: "Approved" })
  assert.deepEqual(staff.claims.map((claim) => [claim.id, claim.instant]), [[id, "open"]])
  assert.deepEqual(await f.counts(), [0, 1])

  // A repeated click finds the saved claim and changes nothing.
  assert.equal(await f.approve(id), "conflict")
})

test("answers that offer both options never approve a claim", async (t) => {
  const f = await setup(t)
  const ask = (...pairs) => Object.fromEntries(pairs.flatMap(([question, answer], index) =>
    [["kind:" + index, "text"], ["question:" + index, question], ["answer:" + index, answer]]))
  const sides = ask(["Which side of the lid is scratched?", "Left"], ["Where is the dent?", "Bottom"], ["Where is the strap fixed?", "Back"])
  const plain = ask(["What colour is the thread?", "Red"], ["How many dents are there?", "3"], ["What is drawn inside the lid?", "dragon"])
  for (const [fields, answers] of [
    [sides, ["left or right", "top or bottom", "front or back"]], [sides, ["left", "bottom", "back"]],
    [plain, ["black or red", "3", "dragon"]], [plain, ["red", "2 or 3", "dragon"]], [plain, ["red", "3", "there is a star by the dragon"]],
  ]) {
    const id = await f.submit("owner", await f.item({}, fields), answers)
    assert.equal(await f.status(id), "Pending", answers.join())
  }
  assert.equal(await f.status(await f.submit("owner", await f.item({}, plain))), "Approved")
})

test("a QR tag of somebody else keeps the claim with staff, who are told", async (t) => {
  const f = await setup(t)
  const { saveHiddenDetails } = f.load("app/workspace/(workspace)/(reporter)/reports/ownership-actions.ts")
  const tagged = async (hash) => {
    await f.rows("SELECT equista.register_item_tag($1,$2,$3,'Blue bottle',$4,'',NULL)", [f.owner, randomUUID(), hash, f.category])
    const [{ report_id: id }] = await f.rows("SELECT * FROM equista.report_item_tag_found($1,$2,$3,now() - interval '1 hour','desk','')", [f.finder, hash, f.zone])
    f.signIn("finder")
    assert.deepEqual(await saveHiddenDetails({}, form({ reportId: id, stamp: "", ...questions })), { saved: true })
    return id
  }
  const other = await f.submit("impostor", await tagged("a".repeat(64)))
  assert.equal(await f.status(other), "Pending")
  assert.deepEqual((await f.claims.getClaimDetail(f.reviewer, other, "Custodian")).signals, [{ kind: "tag_of_another" }])
  assert.equal((await f.claims.getHandoverTarget(f.reviewer, other)).tagOfAnother, true)
  assert.deepEqual((await f.claims.getClaimDetail(f.impostor, other, "Reporter")).signals, [])

  const own = await f.submit("owner", await tagged("b".repeat(64)))
  assert.equal(await f.status(own), "Approved")
  assert.equal((await f.claims.getHandoverTarget(f.reviewer, own)).tagOfAnother, false)
})

test("a lost report that was rewritten after the listing was not written before it", async (t) => {
  const f = await setup(t)
  const phone = await f.report(f.owner, "Lost", { title: "Lost Samsung phone" })
  const bottle = await f.report(f.owner, "Lost", { title: "Lost blue bottle" })
  const found = await f.item()
  await f.rows("UPDATE equista.reports SET created_at = created_at + interval '1 millisecond' WHERE id = $1", [found])
  await f.report(f.owner, "Lost", { title: "Lost blue bottle" }, phone, 1)
  // Saving the same words again changes nothing.
  await f.report(f.owner, "Lost", { title: "Lost blue bottle" }, bottle, 1)
  const read = async (lostId) => {
    const { id } = await f.waiting("owner", found, right, { lostId })
    const { lost, signals } = await f.claims.getClaimDetail(f.reviewer, id, "Custodian")
    await f.value("SELECT equista.withdraw_claim($1,$2)", [f.owner, id])
    return [lost.first, signals.some(({ kind }) => kind === "lost_report_after_listing")]
  }
  assert.deepEqual(await read(phone), [false, true])
  assert.deepEqual(await read(bottle), [true, false])
})

test("joining the staff later does not make old answers doubtful, and a capital ID stays readable", async (t) => {
  const f = await setup(t)
  const found = await f.item()
  f.signIn("friend")
  const entry = await f.claims.getClaimEntry(f.friend, { foundId: found, sourceId: null, candidateId: null })
  const id = randomUUID()
  await assert.rejects(f.actions.submitClaim({}, form({
    id: id.toUpperCase(), foundId: found, ...Object.fromEntries(entry.questions.map((question, index) => ["answer:" + question.id, right[index]])),
  })), Redirect)
  await f.rows("UPDATE equista.profiles SET role = 'Custodian' WHERE id = $1", [f.friend])
  const later = await f.claims.getClaimDetail(f.reviewer, id, "Custodian")
  assert.deepEqual([later.status, later.answersUnavailable, later.assessment?.answers.length, later.signals], ["Approved", false, 3, []])

  const insider = await f.submit("rival", await f.item())
  await f.rows("UPDATE equista.profiles SET role = 'Reporter' WHERE id = $1", [f.rival])
  assert.deepEqual((await f.claims.getClaimDetail(f.reviewer, insider, "Custodian")).signals, [{ kind: "may_know_details" }])
})

test("a custodian who claims the item too learns nothing about the first claim", async (t) => {
  const f = await setup(t)
  const found = await f.item()
  const first = await f.submit("owner", found)
  await f.submit("rival", found)
  const seen = await f.claims.getClaimDetail(f.rival, first, "Custodian")
  assert.deepEqual([seen.reviewConflict, seen.instant, seen.reason, seen.assessment, seen.claimantOwnsTag], [true, null, null, null, false])
  const { claims } = await f.claims.listClaims(f.rival, "Custodian")
  assert.equal(claims.find(({ id }) => id === first).instant, null)
  assert.equal((await f.claims.getClaimDetail(f.reviewer, first, "Custodian")).instant, "contested")
})

test("every condition alone leaves the claim with staff", async (t) => {
  const f = await setup(t)
  const stays = async (id, expected, options) => {
    assert.equal(await f.approve(id, options), expected)
    assert.equal(await f.status(id), "Pending")
    assert.equal(await f.value("SELECT count(*)::int FROM equista.instant_approvals WHERE claim_id = $1", [id]), 0)
    assert.equal(await f.value("SELECT count(*)::int FROM equista.handover_codes WHERE claim_id = $1", [id]), 0)
  }
  /** Ends a claim, so that the next part starts without open claims. */
  const withdraw = (id, actor = f.owner) => f.value("SELECT equista.withdraw_claim($1,$2)", [actor, id])

  await t.test("answers that are wrong, unclear or missing", async () => {
    for (const answers of [["red", "4", "dragon"], ["red", "3", "a funny drawing"], ["red", null, "dragon"]]) {
      const id = await f.submit("owner", await f.item(), answers)
      assert.equal(await f.status(id), "Pending", answers.join())
      await withdraw(id)
    }
  })
  await t.test("words for something valuable in the listing, the notes or the questions", async () => {
    for (const [text, more] of [[{ summary: "A key is tied to it" }], [{ details: "There is money in the lid" }],
      [{}, { "question:2": "What is on the keychain?", "answer:2": "dragon" }]]) {
      const id = await f.submit("owner", await f.item(text, { ...questions, ...more }))
      assert.equal(await f.status(id), "Pending", JSON.stringify([text, more]))
      await withdraw(id)
    }
  })
  await t.test("fewer than three questions, also when the server says that the rule passed", async () => {
    const two = Object.fromEntries(Object.entries(questions).filter(([name]) => !name.endsWith(":2")))
    const { id } = await f.waiting("owner", await f.item({}, two))
    await stays(id, "evidence")
    await withdraw(id)
  })
  await t.test("the category does not allow it", async () => {
    const { id } = await f.waiting()
    await f.allow(false)
    await stays(id, "category")
    await f.allow(true)
    await f.rows("UPDATE equista.categories SET retired_at = now() WHERE id = $1", [f.category])
    await stays(id, "category")
    await f.rows("UPDATE equista.categories SET retired_at = NULL WHERE id = $1", [f.category])
    await withdraw(id)
  })
  await t.test("somebody claimed the item before, in any status, or at the same moment", async () => {
    const { id: first, found } = await f.waiting("impostor", null, ["black", "3", "dragon"])
    const { id: second } = await f.waiting("owner", found)
    await stays(second, "claimed")
    await stays(first, "claimed", { actor: f.impostor })
    await withdraw(first, f.impostor)
    await stays(second, "claimed")
    await withdraw(second)
    const { id: again } = await f.waiting("owner", found)
    await stays(again, "claimed")
    await withdraw(again)
  })
  await t.test("facts about the claimant", async () => {
    const { id: rejected } = await f.waiting("friend")
    await f.value("SELECT equista.decide_claim($1,$2,'reject','No',NULL,NULL,false,NULL)", [f.reviewer, rejected])
    const { id: next } = await f.waiting("friend")
    await stays(next, "signals", { actor: f.friend })
    await withdraw(next, f.friend)

    const { id: insider } = await f.waiting("rival")
    await stays(insider, "signals", { actor: f.rival })
    await withdraw(insider, f.rival)

    for (let count = 0; count < 5; count++) await f.report(f.owner, "Lost", { title: "Lost thing " + count })
    const { id: many } = await f.waiting()
    await stays(many, "signals")
    await withdraw(many)
    await f.rows("UPDATE equista.reports SET status = 'Cancelled' WHERE owner_id = $1", [f.owner])
  })
  await t.test("the item changed, is hidden or is closed", async () => {
    const { id, found } = await f.waiting()
    await stays(id, "stale", { revision: 2 })
    await f.rows("UPDATE equista.reports SET hidden = true, moderation_reason = 'x' WHERE id = $1", [found])
    await stays(id, "conflict")
    await withdraw(id)
  })
  await t.test("a missing key, a rule without a name, and other people", async () => {
    const { id } = await f.waiting()
    await stays(id, "pin_unavailable", { code: null })
    await stays(id, "pin_unavailable", { code: Buffer.from("short") })
    await stays(id, "invalid", { rule: " " })
    for (const actor of [f.impostor, f.finder, f.reviewer, f.admin, randomUUID()]) await stays(id, "unavailable", { actor })
    assert.equal(await f.approve(id), "saved")
  })
  await t.test("a missing key on the server is not an error for the claimant", async () => {
    const saved = f.env.HANDOVER_CODE_KEY
    f.env.HANDOVER_CODE_KEY = ""
    const id = await f.submit("owner", await f.item())
    f.env.HANDOVER_CODE_KEY = saved
    assert.equal(await f.status(id), "Pending")
    await withdraw(id)
  })
})

test("a failure after the claim was saved leaves it pending", async (t) => {
  const f = await setup(t)
  await f.db.exec("DROP FUNCTION equista.issue_handover_code(uuid, bytea)")
  const log = console.error
  console.error = () => {}
  const id = await f.submit("owner", await f.item()).finally(() => { console.error = log })
  assert.equal(await f.status(id), "Pending")
  assert.equal(await f.value("SELECT count(*)::int FROM equista.instant_approvals"), 0)
})

test("two approvals per person in 30 days, and a lost report written later does not block", async (t) => {
  const f = await setup(t)
  const first = await f.submit("owner", await f.item())
  assert.equal(await f.value("SELECT equista.decide_claim($1,$2,'revoke','Mistake',NULL,NULL,false,NULL)", [f.reviewer, first]), "saved")
  assert.equal(await f.state(first), "closed")
  // A revoked approval still counts, but its rejection is a fact of its own, so use other people.
  const friend = [await f.submit("friend", await f.item()), await f.submit("friend", await f.item())]
  assert.deepEqual(await Promise.all(friend.map(f.status)), ["Approved", "Approved"])
  const { id: third } = await f.waiting("friend")
  assert.equal(await f.approve(third, { actor: f.friend }), "limit")
  await f.rows("UPDATE equista.instant_approvals SET approved_at = now() - interval '31 days' WHERE claim_id = $1", [friend[0]])

  const lost = await f.report(f.friend, "Lost", { title: "My blue bottle" })
  const found = await f.item()
  await f.rows("UPDATE equista.reports SET created_at = now() - interval '3 days' WHERE id = $1", [found])
  const late = await f.submit("friend", found, right, { lostId: lost })
  assert.equal(await f.status(late), "Approved")
  assert.equal(await f.value("SELECT linked_lost_verified FROM equista.claims WHERE id = $1", [late]), false)
})

test("the real owner can still claim, and a custodian then has to choose", async (t) => {
  const f = await setup(t)
  const found = await f.item()
  const fast = await f.submit("impostor", found)
  assert.equal(await f.status(fast), "Approved")
  assert.equal(await f.claims.canStartClaim(f.impostor, { foundId: found, sourceId: null, candidateId: null }), false)

  const real = await f.submit("owner", found)
  assert.equal(await f.status(real), "Pending", "the second claim always waits")
  assert.equal(await f.state(fast), "contested")
  assert.deepEqual(await f.unread("claim_contested"),
    [f.reviewer, f.rival].sort().map((who) => ({ who, href: "/workspace/review/" + fast })))
  const queue = await f.claims.listClaims(f.reviewer, "Custodian", { status: "Pending" })
  assert.deepEqual(queue.claims.map(({ id }) => id).sort(), [fast, real].sort())
  assert.deepEqual((await f.claims.listClaims(f.reviewer, "Custodian", { status: "Approved" })).claims, [])
  assert.deepEqual(await f.counts(), [2, 0])
  assert.equal((await f.claims.getClaimDetail(f.impostor, fast, "Reporter")).instant, "open", "the claimant is not told")

  assert.equal(await f.handover(fast, f.impostor), "contested")
  assert.equal(await f.handover(fast, f.impostor, { outcome: "Incomplete" }), "saved")
  assert.equal(await f.value("SELECT status FROM equista.reports WHERE id = $1", [found]), "Open")
  f.signIn("reviewer")
  const refused = await f.actions.recordHandover({}, form({
    id: fast, attempt: randomUUID(), outcome: "Completed", at: "2026-01-01T10:00", note: "", pin: await f.pin(fast, f.impostor),
  }))
  assert.equal(refused.error.message, en("handing.contestedTitle"))

  await t.test("withdrawing the second claim releases the first", async () => {
    await f.rows("BEGIN")
    assert.equal(await f.value("SELECT equista.withdraw_claim($1,$2)", [f.owner, real]), "saved")
    assert.equal(await f.state(fast), "open")
    assert.equal(await f.handover(fast, f.impostor), "saved")
    await f.rows("ROLLBACK")
  })
  await t.test("confirming is for a custodian without a part in it, and makes a normal approval", async () => {
    for (const actor of [f.owner, f.impostor, f.finder, f.admin, randomUUID()])
      assert.equal(await f.confirm(fast, actor), "unavailable")
    assert.equal(await f.confirm(real), "conflict")
    await f.rows("BEGIN")
    f.signIn("reviewer")
    assert.deepEqual(await f.actions.confirmApproval({}, form({ id: fast })), { saved: true })
    assert.equal(await f.state(fast), "confirmed")
    assert.equal(await f.confirm(fast), "saved", "a second click changes nothing")
    assert.deepEqual(await f.rows("SELECT actor_id, outcome FROM equista.audit_events WHERE action = 'claim_approval_confirmed'"),
      [{ actor_id: f.reviewer, outcome: { from: "Approved", to: "Approved", rules: INSTANT_RULE } }])
    assert.equal(await f.claims.canStartClaim(f.friend, { foundId: found, sourceId: null, candidateId: null }), false)
    assert.equal(await f.handover(fast, f.impostor), "saved")
    assert.equal(await f.status(real), "Rejected")
    await f.rows("ROLLBACK")
  })
  await t.test("taking the approval back lets a custodian approve the other person", async () => {
    f.signIn("reviewer")
    const decide = (id, decision) => f.actions.decideClaim({}, form({ id, decision, reason: "Checked", foundRevision: "1" }))
    assert.ok((await decide(real, "approve")).error, "only one approval at a time")
    assert.deepEqual(await decide(fast, "revoke"), { saved: true })
    assert.equal(await f.pin(fast, f.impostor), undefined)
    assert.deepEqual(await decide(real, "approve"), { saved: true })
    assert.equal(await f.state(real), null, "a custodian approved this one")
    assert.equal(await f.handover(real, f.owner), "saved")
  })
})

test("the handover of an automatic approval asks staff to compare, and only then counts for points", async (t) => {
  const f = await setup(t)
  const id = await f.submit("owner", await f.item())
  const give = async (fields) => {
    f.signIn("reviewer")
    return f.actions.recordHandover({}, form({
      id, attempt: randomUUID(), outcome: "Completed", at: "2026-01-01T10:00", note: "", pin: await f.pin(id, f.owner), ...fields,
    }))
  }
  assert.deepEqual((await give({})).error.fields, { compared: en("errors.action.compareTheAnswersFirst") })
  assert.equal((await give({ compared: "yes", pin: "000000" })).pin, "wrong")
  assert.equal(await f.state(id), "open", "a wrong PIN confirms nothing")
  await assert.rejects(give({ compared: "yes" }), Redirect)
  assert.equal(await f.status(id), "Handed over")
  assert.equal(await f.state(id), "confirmed")
  assert.equal(await f.value("SELECT confirmed_by FROM equista.instant_approvals WHERE claim_id = $1", [id]), f.reviewer)
  assert.equal(await f.value("SELECT count(*)::int FROM equista.reward_ledger"), 1)
  const handed = await f.value("SELECT id FROM equista.handovers WHERE claim_id = $1", [id])
  assert.equal(await f.value("SELECT equista.review_reward($1,$2,'dispute')", [f.reviewer, handed]), "unavailable",
    "whoever confirmed it cannot review its points")

  // A custodian who once claimed the item cannot read the answers, so they cannot compare them.
  const found = await f.item()
  await f.allow(false)
  const own = await f.submit("rival", found)
  await f.value("SELECT equista.withdraw_claim($1,$2)", [f.rival, own])
  const { id: other } = await f.waiting("friend", found)
  await f.rows("INSERT INTO equista.instant_approvals (claim_id, rule_version) VALUES ($1, 'test')", [other])
  await f.rows("UPDATE equista.claims SET status = 'Approved', decision_reason = 'test' WHERE id = $1", [other])
  await f.rows("SELECT equista.issue_handover_code($1,$2)", [other, f.key])
  assert.equal(await f.handover(other, f.friend, { actor: f.rival }), "unavailable")
  assert.equal(await f.confirm(other, f.rival), "unavailable")
  assert.equal(await f.handover(other, f.friend), "saved")
})

test("only administrators switch a category, never the photo-only one", async (t) => {
  const f = await setup(t)
  const change = (actor, id, allowed) => f.value("SELECT equista.set_category_instant_approval($1,$2,$3)", [actor, id, allowed])
  for (const actor of [f.owner, f.reviewer, randomUUID()]) assert.equal(await change(actor, f.category, false), "unavailable")
  assert.equal(await change(f.admin, f.category, true), "saved")
  assert.equal(await change(f.admin, f.category, null), "invalid")
  assert.equal(await change(f.admin, f.category, false), "saved")
  assert.deepEqual(await f.rows("SELECT actor_id, subject_id, outcome FROM equista.audit_events WHERE action = 'category_instant_approval_changed'"),
    [{ actor_id: f.admin, subject_id: f.category, outcome: { from: true, to: false } }])
  const photoOnly = await f.value("SELECT id FROM equista.categories WHERE slug = 'photo-first-uncategorized'")
  assert.equal(await change(f.admin, photoOnly, true), "unavailable")
  await assert.rejects(f.rows("UPDATE equista.categories SET instant_approval = true WHERE id = $1", [photoOnly]), /instant_approval_needs_a_kind/)
  await f.rows("INSERT INTO equista.categories (slug, name) VALUES ('new-kind', 'New kind')")
  assert.equal(await f.value("SELECT instant_approval FROM equista.categories WHERE slug = 'new-kind'"), false)

  const { changeInstantApproval } = f.load("app/workspace/(workspace)/staff-actions.ts")
  f.signIn("reviewer")
  assert.ok((await changeInstantApproval({}, form({ id: f.category, allowed: "yes" }))).error)
  f.signIn("admin")
  assert.deepEqual(await changeInstantApproval({}, form({ id: f.category, allowed: "yes" })), { saved: true })
  assert.equal((await f.load("lib/staff/repository.ts").readInstantCategories()).get(f.category), true)
})
