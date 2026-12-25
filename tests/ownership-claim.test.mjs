import assert from "node:assert/strict"
import { randomBytes, randomUUID } from "node:crypto"
import test from "node:test"

import { form, ownershipFixture, Redirect } from "./ownership-fixture.mjs"

const actionsPath = "app/workspace/(workspace)/claim-actions.ts"
const detailsPath = "app/workspace/(workspace)/(reporter)/reports/ownership-actions.ts"

const lining = { "kind:0": "color", "question:0": "What colour is the lining?", "answer:0": "Red", "also:0": "maroon, crimson" }
const coins = { "kind:1": "number", "question:1": "How many coins are inside?", "answer:1": "3" }
const brand = { "kind:2": "choice", "question:2": "Which card is inside?", "answer:2": "Gym card", "options:2": "Bus pass\nGym card\nBank card" }

async function setup(t) {
  const f = await ownershipFixture(t)
  const { saveHiddenDetails } = f.load(detailsPath)
  const { submitClaim, decideClaim, withdrawClaim } = f.load(actionsPath)
  const claims = f.load("lib/claims/repository.ts")
  const ownership = f.load("lib/ownership/repository.ts")
  const { t: en } = (await import("../lib/i18n/messages.ts")).createTranslator("en")

  const save = async (name, reportId, fields) => {
    f.signIn(name)
    const view = await ownership.getHiddenDetails(f[name], reportId)
    return saveHiddenDetails({}, form({ reportId, stamp: view?.stamp ?? "", ...fields }))
  }
  const entry = (name, foundId) =>
    claims.getClaimEntry(f[name], { foundId, sourceId: null, candidateId: null })
  /** Submits as `name`; returns the claim id when it was saved, otherwise the action result. */
  const submit = async (name, foundId, fields = {}, id = randomUUID()) => {
    f.signIn(name)
    try {
      return await submitClaim({}, form({ id, foundId, ...fields }))
    } catch (error) {
      if (!(error instanceof Redirect)) throw error
      assert.equal(error.url, "/workspace/claims/" + id + "?submitted=1")
      return id
    }
  }
  /** Answers by question index. Undefined means "I'm not sure". */
  const answer = async (name, foundId, answers) =>
    Object.fromEntries(
      (await entry(name, foundId)).questions.map(({ id }, index) =>
        answers[index] === undefined ? ["unsure:" + id, "on"] : ["answer:" + id, answers[index]]
      )
    )
  const decide = async (name, claimId, decision) => {
    f.signIn(name)
    return decideClaim({}, form({ id: claimId, decision, reason: "Checked", foundRevision: "1" }))
  }
  const withdraw = (name, id) => {
    f.signIn(name)
    return withdrawClaim({}, form({ id }))
  }
  const detail = (name, id, audience = "Custodian") => claims.getClaimDetail(f[name], id, audience)
  return { ...f, claims, ownership, saveHiddenDetails, en, save, entry, submit, answer, decide, withdraw, detail }
}

test("hidden details: who may write them, sealing, leaks and locks", async (t) => {
  const f = await setup(t)
  const found = await f.report(f.finder, "Found")

  await t.test("only the finder and a custodian without a claim can open or save", async () => {
    for (const name of ["owner", "impostor", "admin"]) {
      assert.equal(await f.ownership.getHiddenDetails(f[name], found), null, name)
      assert.ok((await f.save(name, found, lining)).error, name)
    }
    assert.equal(await f.value("SELECT count(*)::int FROM equista.ownership_details"), 0)
    assert.deepEqual(await f.ownership.getHiddenDetails(f.finder, found), {
      reportId: found, stamp: null, details: [], editable: true, unavailable: false,
    })
    assert.deepEqual(await f.save("finder", found, { ...lining, ...coins, ...brand }), { saved: true })
    const view = await f.ownership.getHiddenDetails(f.finder, found)
    assert.deepEqual(view.details.map((d) => d.answers), [["Red", "maroon", "crimson"], ["3"], ["Gym card"]])
    assert.ok(view.details.every((d) => d.source === "finder"))
    assert.deepEqual((await f.ownership.getHiddenDetails(f.reviewer, found)).details, view.details)
    const lost = await f.report(f.owner, "Lost")
    assert.equal(await f.ownership.getHiddenDetails(f.owner, lost), null)
  })

  await t.test("nothing readable reaches the database", async () => {
    const [row] = await f.rows("SELECT ciphertext, detail_count FROM equista.ownership_details")
    const text = Buffer.from(row.ciphertext).toString("latin1")
    assert.doesNotMatch(text, /lining|Red|coins|Gym/i)
    assert.equal(row.detail_count, 3)
    const sent = JSON.stringify(f.session.queries)
    assert.doesNotMatch(sent, /What colour is the lining|maroon|Gym card/)
    const audit = await f.rows("SELECT action, outcome FROM equista.audit_events WHERE action LIKE 'ownership%'")
    assert.deepEqual(audit, [
      { action: "ownership_details_saved", outcome: { count: 3 } },
      { action: "ownership_details_opened", outcome: {} },
    ])
  })

  await t.test("ids survive an unchanged question and change with a new wording", async () => {
    const before = (await f.ownership.getHiddenDetails(f.finder, found)).details
    const ids = Object.fromEntries(before.map(({ id }, index) => ["id:" + index, id]))
    const edited = { ...lining, ...coins, ...brand, ...ids, "answer:0": "Maroon", "question:1": "How many coins does it hold?" }
    assert.deepEqual(await f.save("reviewer", found, edited), { saved: true })
    const after = (await f.ownership.getHiddenDetails(f.finder, found)).details
    assert.equal(after[0].id, before[0].id)
    assert.equal(after[0].source, "finder")
    assert.notEqual(after[1].id, before[1].id)
    assert.equal(after[1].source, "custodian")
  })

  await t.test("answers that anyone can read are refused with field errors and the typed values", async () => {
    const other = await f.report(f.finder, "Found", { title: "Black wallet", summary: "Two cards and a star sticker" })
    const refused = async (fields, field, key) => {
      const result = await f.save("finder", other, fields)
      assert.equal(result.error?.fields?.[field], f.en("errors.ownership." + key), JSON.stringify(fields))
      assert.equal(result.values[field], fields[field] ?? undefined)
    }
    const row = (kind, question, answer, more = {}) => ({ "kind:0": kind, "question:0": question, "answer:0": answer, ...more })
    await refused(row("color", "What colour is it?", "black"), "answer:0", "answerPublic")
    await refused(row("color", "What colour is it?", "කළු පාට"), "answer:0", "answerPublic")
    await refused(row("color", "What colour is it?", "Dark", { "also:0": "black" }), "answer:0", "answerPublic")
    await refused(row("number", "How many cards?", "2"), "answer:0", "answerPublic")
    await refused(row("text", "What is on the back?", "star stiker"), "answer:0", "answerPublic")
    await refused(row("text", "Which building is on the receipt?", "Canteen"), "answer:0", "answerPublic")
    await refused(row("color", "Is the red lining torn?", "red"), "question:0", "questionGivesAnswer")
    await refused(row("text", "What is on the heart keychain?", "heart keychain"), "question:0", "questionGivesAnswer")
    await refused(row("number", "How many coins?", "a few"), "answer:0", "expectedNumber")
    await refused(row("choice", "Which logo?", "Nike", { "options:0": "Nike" }), "options:0", "options")
    await refused(row("text", "What is inside?", ""), "answer:0", "answer")
    await refused(row("text", "", "a photo"), "question:0", "question")
    await refused(row("text", "x".repeat(161), "a photo"), "question:0", "question")
    await refused(row("text", "Who has the number 077 123 4567?", "a friend"), "question:0", "questionContact")
    await refused(row("text", "Is it from kasun@example.com?", "a friend"), "question:0", "questionContact")
    await refused(row("choice", "Which number is inside?", "0771234567", { "options:0": "0771234567\n0711234567" }), "options:0", "optionsContact")
    await refused(row("text", "What is inside?", "not sure"), "answer:0", "answerUnsure")
    await refused(row("hint", "What is inside?", "a photo"), "kind:0", "kind")
    await refused({
      ...row("text", "What is inside?", "a photo"),
      "kind:1": "text", "question:1": "Who is in the photo?", "answer:1": "a dog",
    }, "answer:0", "answerInQuestion")
    await refused({
      ...row("text", "What is inside?", "a ticket"),
      "kind:1": "text", "question:1": "what is  inside?", "answer:1": "a ticket",
    }, "question:1", "questionRepeated")
    assert.equal((await f.ownership.getHiddenDetails(f.finder, other)).stamp, null)
  })

  await t.test("a stale form, a rate limit and a missing key change nothing", async () => {
    const before = await f.value("SELECT stamp FROM equista.ownership_details WHERE report_id=$1", [found])
    f.signIn("finder")
    const stale = await f.saveHiddenDetails({}, form({ reportId: found, stamp: randomUUID(), ...lining }))
    assert.equal(stale.error.message, f.en("errors.ownership.stale"))
    f.session.limited = true
    assert.match((await f.save("finder", found, lining)).error.message, /Try again in 1 minute/)
    f.session.limited = false
    const key = f.env.CLAIM_EVIDENCE_KEYS
    const fresh = await f.report(f.finder, "Found")
    for (const broken of [undefined, "", "not json", JSON.stringify({ 1: "short" })]) {
      f.env.CLAIM_EVIDENCE_KEYS = broken
      const missing = await f.save("finder", fresh, lining)
      assert.equal(missing.error.message, f.en("errors.action.privateEvidenceStorageIsUnavailableTryAgain"))
      assert.equal(missing.values["answer:0"], "Red")
      assert.equal((await f.ownership.getHiddenDetails(f.finder, found)).unavailable, true)
      assert.ok((await f.save("finder", found, lining)).error)
    }
    f.env.CLAIM_EVIDENCE_KEYS = key
    assert.equal(await f.value("SELECT stamp FROM equista.ownership_details WHERE report_id=$1", [found]), before)
  })

  await t.test("a row copied onto another report cannot be opened", async () => {
    const other = await f.report(f.finder, "Found")
    await f.rows("ALTER TABLE equista.ownership_details DROP CONSTRAINT ownership_details_key_version_nonce_key")
    await f.rows(`INSERT INTO equista.ownership_details (report_id, detail_count, ciphertext, nonce, key_version)
      SELECT $1, detail_count, ciphertext, nonce, key_version FROM equista.ownership_details WHERE report_id=$2`, [other, found])
    const view = await f.ownership.getHiddenDetails(f.finder, other)
    assert.deepEqual([view.unavailable, view.details], [true, []])
  })

  await t.test("details lock during a claim, unlock after it and disappear when the report closes", async () => {
    const claim = await f.submit("impostor", found, await f.answer("impostor", found, ["blue"]))
    assert.equal(typeof claim, "string")
    assert.equal((await f.ownership.getHiddenDetails(f.finder, found)).editable, false)
    assert.equal((await f.save("finder", found, lining)).error.message, f.en("errors.ownership.locked"))
    assert.deepEqual(await f.withdraw("impostor", claim), { saved: true })
    assert.equal((await f.ownership.getHiddenDetails(f.finder, found)).editable, true)
    assert.equal(await f.value("SELECT equista.transition_report($1,$2,1,'Closed')", [f.finder, found]), "saved")
    assert.equal(await f.value("SELECT count(*)::int FROM equista.ownership_details WHERE report_id=$1", [found]), 0)
    assert.equal((await f.detail("reviewer", claim)).assessment.answers[0].expected, "Maroon")
  })

  await t.test("clearing every row removes the details", async () => {
    const other = await f.report(f.finder, "Found")
    assert.deepEqual(await f.save("finder", other, lining), { saved: true })
    assert.deepEqual(await f.save("finder", other, { "kind:0": "color", "question:0": "", "answer:0": "" }), { saved: true })
    assert.equal((await f.ownership.getHiddenDetails(f.finder, other)).stamp, null)
    assert.deepEqual((await f.entry("owner", other)).questions, [])
  })
})

test("claiming an item with hidden details", async (t) => {
  const f = await setup(t)
  const lost = await f.report(f.owner, "Lost", { summary: "Lost at lunch", details: "The lining is red." })
  const found = await f.report(f.finder, "Found")
  await f.save("finder", found, { ...lining, ...coins, ...brand })
  let ownerClaim
  let impostorClaim

  await t.test("the claimant sees questions only, in a stable order", async () => {
    const first = await f.entry("owner", found)
    assert.deepEqual((await f.entry("impostor", found)).questions, first.questions)
    assert.equal(first.questionsUnavailable, false)
    for (const question of first.questions)
      assert.deepEqual(Object.keys(question).sort(), ["id", "kind", "options", "question"])
    assert.deepEqual([...first.questions[2].options].sort(), ["Bank card", "Bus pass", "Gym card"])
    assert.doesNotMatch(JSON.stringify(first), /"Red"|maroon|expected|answers/)
    assert.equal(await f.entry("finder", found), null)
  })

  await t.test("every question needs an answer or a doubt, and the errors do not judge", async () => {
    const { questions } = await f.entry("owner", found)
    const [colour, number, choice] = questions.map(({ id }) => id)
    const result = await f.submit("owner", found, { ["answer:" + number]: "a few", ["answer:" + choice]: "Passport", evidence: "typed text" })
    assert.deepEqual(result.error.fields, {
      ["answer:" + colour]: f.en("errors.ownership.answerOrUnsure"),
      ["answer:" + number]: f.en("errors.ownership.answerNumber"),
      ["answer:" + choice]: f.en("errors.ownership.answerOption"),
    })
    assert.equal(result.values.evidence, "typed text")
    assert.equal(result.values["answer:" + number], "a few")
    const empty = await f.submit("owner", found, await f.answer("owner", found, []))
    assert.ok(empty.error.fields.evidence, "all doubts and no text proves nothing")
    const old = await f.submit("owner", found, { ["answer:" + randomUUID()]: "red" })
    assert.equal(old.error.message, f.en("errors.ownership.questionsChanged"))
    assert.equal(await f.value("SELECT count(*)::int FROM equista.claims"), 0)
  })

  await t.test("a missing key keeps what was typed and stores nothing", async () => {
    const fields = await f.answer("owner", found, ["red", "3", "Gym card"])
    const key = f.env.CLAIM_EVIDENCE_KEYS
    f.env.CLAIM_EVIDENCE_KEYS = undefined
    assert.equal((await f.entry("owner", found)).questionsUnavailable, true)
    const result = await f.submit("owner", found, { ...fields, evidence: "My words" })
    f.env.CLAIM_EVIDENCE_KEYS = key
    assert.equal(result.error.message, f.en("errors.action.privateEvidenceStorageIsUnavailableTryAgain"))
    assert.equal(result.values.evidence, "My words")
    for (const [name, value] of Object.entries(fields)) assert.equal(result.values[name], value)
    assert.equal(await f.value("SELECT count(*)::int FROM equista.claims"), 0)
  })

  await t.test("a good claim is saved once, sealed, and a retry with the same id changes nothing", async () => {
    const id = randomUUID()
    const fields = { ...(await f.answer("owner", found, ["රතු පාට", "තුනයි", "Gym card"])), lostId: lost }
    assert.equal(await f.submit("owner", found, fields, id), id)
    const stored = await f.rows("SELECT * FROM equista.claim_answers")
    assert.equal(await f.submit("owner", found, fields, id), id)
    assert.deepEqual(await f.rows("SELECT * FROM equista.claim_answers"), stored)
    assert.equal(stored.length, 1)
    assert.doesNotMatch(Buffer.from(stored[0].ciphertext).toString("utf8"), /strong|Gym|රතු/)
    assert.equal((await f.submit("owner", found, fields)).error.message, f.en("errors.action.youAlreadyHaveAPendingClaimFor"))
    assert.ok((await f.submit("impostor", found, fields, id)).error, "another person cannot reuse the id")
    await assert.rejects(f.rows("UPDATE equista.claim_answers SET question_count = 1"), /append-only/)
    await assert.rejects(f.rows("DELETE FROM equista.claim_answers"), /append-only/)
    ownerClaim = id
  })

  await t.test("the reviewer sees the assessment, the finder and other people do not", async () => {
    const detail = await f.detail("reviewer", ownerClaim)
    assert.equal(detail.band, "strong")
    assert.deepEqual(detail.assessment.answers.map(({ verdict, expected }) => [verdict, expected]), [
      ["prior", "Red"], ["hidden", "3"], ["hidden", "Gym card"],
    ])
    assert.equal(detail.evidence, "")
    assert.equal(detail.answersUnavailable, false)
    assert.equal(detail.canApprove, true)
    const { claims } = await f.claims.listClaims(f.reviewer, "Custodian")
    assert.deepEqual(claims.map(({ id, band }) => [id, band]), [[ownerClaim, "strong"]])
    for (const name of ["finder", "impostor", "admin"]) {
      assert.equal(await f.detail(name, ownerClaim), null, name)
      assert.equal(await f.detail(name, ownerClaim, "Reporter"), null, name)
      assert.equal(await f.ownership.readClaimAnswers(f[name], ownerClaim), null, name)
      assert.deepEqual(await f.ownership.readClaimSignals(f[name], ownerClaim), [], name)
    }
    assert.equal(
      await f.value("SELECT count(*)::int FROM equista.audit_events WHERE action='claim_evidence_opened' AND actor_id=$1 AND subject_id=$2", [f.reviewer, ownerClaim]),
      1
    )
    await f.detail("reviewer", ownerClaim)
    assert.equal(await f.value("SELECT count(*)::int FROM equista.audit_events WHERE action='claim_evidence_opened'"), 1)
  })

  await t.test("no value returned to a claimant says how they did", async () => {
    impostorClaim = await f.submit("impostor", found, {
      ...(await f.answer("impostor", found, ["Blue", undefined, "Bus pass"])), evidence: "Black wallet with my papers",
    })
    const detail = await f.detail("impostor", impostorClaim, "Reporter")
    const list = await f.claims.listClaims(f.impostor, "Reporter")
    assert.deepEqual(detail.submittedAnswers, [
      { question: "What colour is the lining?", answer: "Blue" },
      { question: "How many coins are inside?", answer: null },
      { question: "Which card is inside?", answer: "Bus pass" },
    ])
    assert.deepEqual([detail.band, detail.assessment, detail.signals, detail.foundPhoto, detail.foundDetails], [null, null, [], null, null])
    assert.deepEqual(list.claims.map((claim) => claim.band), [null])
    for (const returned of [detail, list, await f.entry("impostor", found)])
      assert.doesNotMatch(
        JSON.stringify(returned, (key, item) => (key === "questions" ? undefined : item)),
        /\bRed\b|maroon|Gym card|verdict|expected|wrong|hidden":"|bits|attempt|ciphertext|keyVersion/i
      )
    // The staff view of one's own claim is refused, whatever the audience argument says.
    assert.equal(await f.detail("impostor", impostorClaim), null)
  })

  await t.test("the reviewer sees neutral signals and which words were already public", async () => {
    const detail = await f.detail("reviewer", impostorClaim)
    assert.equal(detail.band, "none")
    assert.deepEqual(detail.assessment.answers.map((a) => a.verdict), ["wrong", "unsure", "wrong"])
    assert.deepEqual(detail.assessment.statement.publicTerms, ["black", "wallet"])
    assert.deepEqual(detail.signals, [{ kind: "competing_claims", count: 1 }])
  })

  await t.test("a second attempt is capped, counted and flagged", async () => {
    assert.deepEqual(await f.decide("reviewer", impostorClaim, "reject"), { saved: true })
    const again = await f.submit("impostor", found, await f.answer("impostor", found, ["red", "3", "Gym card"]))
    const detail = await f.detail("reviewer", again)
    assert.equal(detail.assessment.attempt, 2)
    assert.ok(detail.assessment.bits > 4.5)
    assert.equal(detail.band, "mixed")
    assert.deepEqual(detail.signals, [
      { kind: "recent_rejections", count: 1 },
      { kind: "repeat_attempt", attempt: 2 },
      { kind: "competing_claims", count: 1 },
    ])
    await f.withdraw("impostor", again)
  })

  await t.test("a custodian who claims the same item reads no answers and decides nothing", async () => {
    const own = await f.submit("rival", found, await f.answer("rival", found, ["red", "3", "Gym card"]))
    for (const claim of [own, ownerClaim]) {
      const detail = await f.detail("rival", claim)
      assert.equal(detail.reviewConflict, true)
      assert.deepEqual([detail.band, detail.assessment, detail.signals, detail.foundPhoto, detail.lostPhoto, detail.canApprove],
        [null, null, [], null, null, false])
      for (const decision of ["approve", "reject"]) assert.ok((await f.decide("rival", claim, decision)).error)
    }
    assert.doesNotMatch(JSON.stringify(await f.detail("rival", ownerClaim)), /Red|Gym card|verdict/)
    assert.deepEqual((await f.claims.listClaims(f.rival, "Custodian")).claims.map((c) => c.band), [null, null, null, null])
    assert.equal(await f.ownership.getHiddenDetails(f.rival, found), null)
    // Staff could have opened the details before claiming, so repeating them is no proof.
    const review = await f.detail("reviewer", own)
    assert.deepEqual(review.assessment.answers.map((a) => a.verdict), ["public", "public", "public"])
    assert.equal(review.band, "none")
    assert.ok(review.signals.some(({ kind }) => kind === "may_know_details"))
    await f.withdraw("rival", own)
    // Free to decide again, but the answers stay closed: they could still claim it once more.
    const other = await f.detail("rival", ownerClaim)
    assert.deepEqual([other.reviewConflict, other.submittedAnswers, other.answersUnavailable, other.canApprove], [false, [], true, false])
    assert.ok((await f.decide("rival", ownerClaim, "approve")).error)
  })

  await t.test("approval needs readable answers and gives the claimant the clear photo", async () => {
    const key = f.env.CLAIM_EVIDENCE_KEYS
    f.env.CLAIM_EVIDENCE_KEYS = JSON.stringify({ 1: randomBytes(32).toString("base64url") })
    const unreadable = await f.detail("reviewer", ownerClaim)
    assert.deepEqual([unreadable.answersUnavailable, unreadable.canApprove, unreadable.band], [true, false, null])
    f.signIn("reviewer")
    const { decideClaim } = f.load(actionsPath)
    const fields = { id: ownerClaim, decision: "approve", reason: "Checked", foundRevision: "1", lostRevision: "1", sameItem: "no" }
    assert.equal((await decideClaim({}, form(fields))).error.message, f.en("errors.action.ownershipEvidenceIsUnavailableReviewTheClaim"))
    f.env.CLAIM_EVIDENCE_KEYS = key
    assert.equal((await f.detail("owner", ownerClaim, "Reporter")).foundPhoto, null)
    assert.deepEqual(await decideClaim({}, form(fields)), { saved: true })
    assert.deepEqual((await f.detail("owner", ownerClaim, "Reporter")).foundPhoto, { reportId: found, revision: 1 })
  })

  await t.test("answers given after an approval was revoked prove nothing new, because the photo was open", async () => {
    assert.deepEqual(await f.decide("reviewer", ownerClaim, "revoke"), { saved: true })
    const again = await f.submit("owner", found, { ...(await f.answer("owner", found, ["red", "3", "Gym card"])), lostId: lost })
    const { assessment } = await f.detail("reviewer", again)
    assert.deepEqual(assessment.answers.map((a) => a.verdict), ["public", "public", "public"])
    assert.deepEqual([assessment.band, assessment.bits], ["none", 0])
  })
})

test("questions added while an early claim waits, and who counts as an insider", async (t) => {
  const f = await setup(t)

  await t.test("a first set can be added to a pending claim but not changed or removed", async () => {
    const found = await f.report(f.finder, "Found")
    const early = await f.submit("impostor", found, { evidence: "Mine" })
    assert.deepEqual((await f.detail("reviewer", early)).signals, [])
    assert.deepEqual(await f.save("finder", found, { ...lining, ...coins }), { saved: true })
    for (const fields of [lining, {}]) assert.equal((await f.save("finder", found, fields)).error.message, f.en("errors.ownership.locked"))
    assert.deepEqual((await f.detail("reviewer", early)).signals, [{ kind: "sent_before_questions" }])
    assert.equal((await f.entry("owner", found)).questions.length, 2)
    const answered = await f.submit("owner", found, await f.answer("owner", found, ["red", "3"]))
    assert.deepEqual((await f.detail("reviewer", answered)).signals, [{ kind: "competing_claims", count: 1 }])
  })

  await t.test("nothing can be added once a claim is approved", async () => {
    const found = await f.report(f.finder, "Found")
    const claim = await f.submit("owner", found, { evidence: "Mine" })
    assert.deepEqual(await f.decide("reviewer", claim, "approve"), { saved: true })
    assert.equal((await f.save("finder", found, lining)).error.message, f.en("errors.ownership.locked"))
    assert.deepEqual((await f.detail("reviewer", claim)).signals, [], "the approval itself does not flag its claimant")
  })

  await t.test("a custodian who logged the item gets no credit for an older report", async () => {
    const lost = await f.report(f.rival, "Lost", { details: "Red lining, 3 coins inside" })
    const found = randomUUID()
    const location = await f.value("INSERT INTO equista.desk_locations (id, name) VALUES (gen_random_uuid(), 'Shelf') RETURNING id")
    await f.rows(
      `SELECT result FROM equista.save_desk_intake($1,$2,'Black wallet','Handed in','SECRET-NOTE',$3,$4,now() - interval '1 day',
        'keep',NULL,NULL,false,NULL,$5,'Finder')`,
      [f.rival, found, f.category, f.zone, location]
    )
    await f.save("rival", found, { ...lining, ...coins })
    const claim = await f.submit("rival", found, { ...(await f.answer("rival", found, ["red", "3"])), lostId: lost })
    const { band, assessment, signals } = await f.detail("reviewer", claim)
    assert.deepEqual([band, assessment.answers.map((a) => a.verdict)], ["none", ["public", "public"]])
    assert.ok(signals.some(({ kind }) => kind === "may_know_details"))

    // The staff note is closed to a custodian with a claim, and reading it is recorded.
    const { getDeskItem } = f.load("lib/desk/repository.ts")
    assert.equal((await getDeskItem(f.rival, found)).item.details, null)
    assert.equal((await getDeskItem(f.reviewer, found)).item.details, "SECRET-NOTE")
    assert.deepEqual(
      await f.rows("SELECT actor_id FROM equista.audit_events WHERE action='desk_note_opened' AND subject_id=$1", [found]),
      [{ actor_id: f.reviewer }]
    )
  })

  await t.test("a former custodian who read a claim on the item is an insider", async () => {
    const found = await f.report(f.finder, "Found", { photo: false })
    const other = await f.report(f.finder, "Found", { photo: false })
    for (const id of [found, other]) await f.save("finder", id, { ...lining, ...coins })
    const seen = await f.submit("owner", found, await f.answer("owner", found, ["red"]))
    await f.rows("UPDATE equista.profiles SET role='Reporter' WHERE id=$1", [f.impostor])
    await f.rows("SELECT set_config('equista.actor_id', $1, false)", [f.admin])
    await f.rows("UPDATE equista.profiles SET role='Custodian' WHERE id=$1", [f.impostor])
    await f.detail("impostor", seen)
    await f.rows("UPDATE equista.profiles SET role='Reporter' WHERE id=$1", [f.impostor])
    const verdicts = async (id) => {
      const claim = await f.submit("impostor", id, await f.answer("impostor", id, ["red", "3"]))
      const { assessment, signals } = await f.detail("reviewer", claim)
      return [assessment.answers.map((a) => a.verdict), signals.some(({ kind }) => kind === "may_know_details")]
    }
    assert.deepEqual(await verdicts(found), [["public", "public"], true])
    assert.deepEqual(await verdicts(other), [["hidden", "hidden"], false])
  })

  await t.test("a former custodian who received or moved the item is an insider", async () => {
    const shelves = await f.rows("INSERT INTO equista.desk_locations (id, name) VALUES (gen_random_uuid(), 'Shelf 1'), (gen_random_uuid(), 'Shelf 2') RETURNING id")
    for (const handled of ["received", "moved"]) {
      const found = await f.report(f.finder, "Found", { photo: false })
      await f.save("finder", found, lining)
      await f.rows("UPDATE equista.profiles SET role='Custodian' WHERE id=$1", [f.impostor])
      const receiver = handled === "received" ? f.impostor : f.reviewer
      assert.equal(await f.value("SELECT equista.receive_desk_item($1, $2, $3)", [receiver, found, shelves[0].id]), "saved")
      if (handled === "moved")
        assert.equal(await f.value("SELECT equista.record_desk_event($1, $2, 'moved', $3, NULL)", [f.impostor, found, shelves[1].id]), "saved")
      await f.rows("UPDATE equista.profiles SET role='Reporter' WHERE id=$1", [f.impostor])
      const claim = await f.submit("impostor", found, await f.answer("impostor", found, ["red"]))
      const { assessment, signals } = await f.detail("reviewer", claim)
      assert.deepEqual([assessment.answers[0].verdict, assessment.bits], ["public", 0], handled)
      assert.ok(signals.some(({ kind }) => kind === "may_know_details"), handled)
    }
  })

  await t.test("one lost report per colour earns no prior credit", async () => {
    const lost = []
    for (const color of ["red", "blue", "green"])
      lost.push(await f.report(f.owner, "Lost", { summary: `Wallet with ${color} lining`, photo: false }))
    const found = await f.report(f.finder, "Found", { photo: false })
    await f.save("finder", found, lining)
    const claim = await f.submit("owner", found, { ...(await f.answer("owner", found, ["red"])), lostId: lost[0] })
    const { assessment } = await f.detail("reviewer", claim)
    assert.equal(assessment.answers[0].verdict, "hidden")
  })
})

test("items without hidden details keep the free-text claim", async (t) => {
  const f = await setup(t)
  const found = await f.report(f.finder, "Found")
  assert.deepEqual((await f.entry("owner", found)).questions, [])
  const refused = await f.submit("owner", found)
  assert.equal(refused.error.fields.evidence, f.en("errors.action.enterAPrivateIdentifyingDetailUpTo"))
  const claim = await f.submit("owner", found, { evidence: "Black wallet with a torn corner" })
  const detail = await f.detail("reviewer", claim)
  assert.equal(detail.evidence, "Black wallet with a torn corner")
  assert.equal(detail.band, null)
  assert.deepEqual(detail.assessment.answers, [])
  assert.deepEqual(detail.assessment.statement.publicTerms, ["black", "wallet"])
  assert.equal(detail.assessment.statement.newTerms.includes("corner"), true)
  assert.equal(detail.canApprove, true)
  assert.deepEqual((await f.detail("owner", claim, "Reporter")).submittedAnswers, [])

  // A first free-text claim is not an attempt at the questions added later.
  await f.withdraw("owner", claim)
  await f.save("finder", found, { ...lining, ...coins })
  const answered = await f.submit("owner", found, await f.answer("owner", found, ["red", "3"]))
  assert.equal((await f.detail("reviewer", answered)).assessment.attempt, 1)
})

test("the claim, its text and its answers are stored together or not at all", async (t) => {
  const f = await setup(t)
  const found = await f.report(f.finder, "Found")
  await f.save("finder", found, { ...lining, ...coins })
  const stamp = await f.value("SELECT stamp FROM equista.ownership_details WHERE report_id=$1", [found])
  const submit = (fields = {}, id = randomUUID()) => {
    const { evidence = "aa", nonce = randomBytes(12).toString("hex"), details = stamp, attempt = 1, count = 2, answers = "bb".repeat(20), answersNonce = randomBytes(12).toString("hex") } = fields
    return f.value(
      `SELECT equista.submit_claim($1,$2,$3,NULL,NULL,NULL,decode(repeat($4,20),'hex'),decode($5,'hex'),1,
        $6,$7,$8,decode($9,'hex'),decode($10,'hex'),1)`,
      [f.owner, id, found, evidence, nonce, details, attempt, count, answers, answersNonce]
    )
  }
  const counts = () => f.rows(`SELECT (SELECT count(*)::int FROM equista.claims) AS claims,
    (SELECT count(*)::int FROM equista.claim_evidence) AS evidence,
    (SELECT count(*)::int FROM equista.claim_answers) AS answers`)

  // The old nine-argument call cannot skip the questions.
  assert.equal(
    await f.value("SELECT equista.submit_claim($1,$2,$3,NULL,NULL,NULL,decode(repeat('aa',20),'hex'),decode(repeat('ab',12),'hex'),1)", [f.owner, randomUUID(), found]),
    "questions"
  )
  assert.equal(await submit({ details: randomUUID() }), "questions")
  assert.equal(await submit({ details: null }), "questions")
  assert.equal(await submit({ attempt: 2 }), "questions")
  assert.equal(await submit({ count: 1 }), "questions")
  assert.equal(await submit({ answers: null }), "questions")
  assert.equal(await submit({ answers: "bb" }), "invalid")
  assert.equal(await submit({ answersNonce: "bb" }), "invalid")
  assert.equal(await submit({ evidence: "" }), "invalid")

  // A failure on the last insert undoes the first two.
  const reused = randomBytes(12).toString("hex")
  const other = await f.report(f.finder, "Found")
  assert.equal(
    await f.value(
      `SELECT equista.submit_claim($1,$2,$3,NULL,NULL,NULL,decode(repeat('aa',20),'hex'),decode(repeat('ac',12),'hex'),1,
        NULL,1,0,decode(repeat('bb',20),'hex'),decode($4,'hex'),1)`,
      [f.impostor, randomUUID(), other, reused]
    ),
    "saved"
  )
  const before = await counts()
  await assert.rejects(submit({ answersNonce: reused }), /duplicate key/)
  assert.deepEqual(await counts(), before)
  assert.equal(await submit(), "saved")
  assert.equal((await counts())[0].answers, 2)
})

test("signals are facts for the reviewer only", async (t) => {
  const f = await setup(t)
  const found = await f.report(f.finder, "Found")
  await f.rows("ALTER TABLE equista.reports DISABLE TRIGGER USER")
  await f.rows("UPDATE equista.reports SET created_at = now() - interval '90 minutes' WHERE id = $1", [found])
  await f.rows("ALTER TABLE equista.reports ENABLE TRIGGER USER")
  const lost = await f.report(f.impostor, "Lost")
  for (let index = 0; index < 4; index++) await f.report(f.impostor, "Lost")
  const claim = await f.submit("impostor", found, { evidence: "Mine", lostId: lost })
  assert.deepEqual((await f.detail("reviewer", claim)).signals, [
    { kind: "lost_report_after_listing", hours: 2 },
    { kind: "many_open_lost_reports", count: 5 },
  ])
  assert.deepEqual((await f.detail("impostor", claim, "Reporter")).signals, [])

  // Losing to a verified handover is not a rejection of this person's evidence.
  await f.withdraw("impostor", claim)
  const next = await f.submit("impostor", found, { evidence: "Mine" })
  await f.rows("SELECT set_config('equista.actor_id', $1, false)", [f.reviewer])
  await f.rows("UPDATE equista.claims SET status='Rejected', decision_reason='A verified handover closed a report on this claim.' WHERE id=$1", [next])
  const elsewhere = await f.submit("impostor", await f.report(f.finder, "Found"), { evidence: "Mine" })
  assert.deepEqual((await f.detail("reviewer", elsewhere)).signals, [{ kind: "many_open_lost_reports", count: 5 }])
})

test("a desk item takes details from custodians, not from the person who handed it in", async (t) => {
  const f = await setup(t)
  const found = randomUUID()
  const location = await f.value("INSERT INTO equista.desk_locations (id, name) VALUES (gen_random_uuid(), 'Shelf') RETURNING id")
  assert.equal(
    await f.value(
      `SELECT result FROM equista.save_desk_intake($1,$2,'Black wallet','Handed in','',$3,$4,now() - interval '1 day',
        'keep',NULL,NULL,false,NULL,$5,'Finder')`,
      [f.reviewer, found, f.category, f.zone, location]
    ),
    "saved"
  )
  assert.equal(await f.ownership.getHiddenDetails(f.finder, found), null)
  assert.deepEqual(await f.save("rival", found, lining), { saved: true })
  assert.equal((await f.ownership.getHiddenDetails(f.reviewer, found)).details[0].source, "custodian")
  const claim = await f.submit("owner", found, await f.answer("owner", found, ["red"]))
  assert.equal((await f.detail("reviewer", claim)).band, "mixed")
})

test("the account download holds the person's own answers and details, not the assessment", async (t) => {
  const f = await setup(t)
  const found = await f.report(f.finder, "Found")
  await f.save("finder", found, { ...lining, ...coins })
  const claim = await f.submit("owner", found, await f.answer("owner", found, ["blue", "3"]))
  const { exportAccount } = f.load("lib/account/export.ts")
  const mine = await exportAccount({ id: f.owner, email: "owner@student.nibm.lk" })
  assert.deepEqual(mine.claims.map(({ id, evidence, answers }) => ({ id, evidence, answers })), [{
    id: claim, evidence: null,
    answers: [
      { question: "What colour is the lining?", answer: "blue" },
      { question: "How many coins are inside?", answer: "3" },
    ],
  }])
  assert.deepEqual(mine.hidden_details, [])
  assert.doesNotMatch(JSON.stringify(mine), /"Red"|verdict|band|ciphertext/)
  const finders = await exportAccount({ id: f.finder, email: "finder@student.nibm.lk" })
  assert.deepEqual(finders.hidden_details.map((row) => [row.report_id, row.details.length]), [[found, 2]])
  assert.deepEqual(finders.claims, [])
})

test("the home screens read claim progress and the longest wait from the lists", async (t) => {
  const f = await setup(t)
  const reports = f.load("lib/reports/repository.ts")
  const { readReporterHome, readCustodianHome } = f.load("app/workspace/(workspace)/dashboard/data.ts")
  const status = async (name, id) =>
    (await reports.listOwnedReports(f[name])).find((report) => report.id === id).claimStatus

  const lost = await f.report(f.owner, "Lost")
  const found = await f.report(f.finder, "Found")
  const second = await f.report(f.finder, "Found")
  assert.deepEqual([await status("owner", lost), await status("finder", found)], [null, null])

  const first = await f.submit("owner", found, { evidence: "A torn corner", lostId: lost })
  const other = await f.submit("impostor", found, { evidence: "It is mine" })
  const last = await f.submit("impostor", second, { evidence: "This one too" })
  assert.deepEqual(
    [await status("owner", lost), await status("finder", found), await status("finder", second)],
    ["Pending", "Pending", "Pending"]
  )

  const ids = async (options) => (await f.claims.listClaims(f.reviewer, "Custodian", options)).claims.map(({ id }) => id)
  assert.deepEqual(await ids({ oldestFirst: true }), [first, other, last])
  assert.deepEqual(await ids(), [last, other, first])
  assert.deepEqual(await ids({ oldestFirst: true, limit: 1, page: 2 }), [other])
  assert.deepEqual((await readCustodianHome(f.reviewer)).pending.map(({ id }) => id), [first, other, last])

  f.signIn("reviewer")
  const { decideClaim } = f.load(actionsPath)
  assert.deepEqual(await decideClaim({}, form({
    id: first, decision: "approve", reason: "Checked", foundRevision: "1", lostRevision: "1", sameItem: "no",
  })), { saved: true })
  assert.deepEqual((await readReporterHome(f.owner)).shown.map(({ claimStatus }) => claimStatus), ["Approved"])
  // An approval wins over another claim that is still waiting.
  assert.equal(await status("finder", found), "Approved")
  await f.decide("reviewer", last, "reject")
  assert.equal(await status("finder", second), null)
})
