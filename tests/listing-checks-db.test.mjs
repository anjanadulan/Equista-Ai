import assert from "node:assert/strict"
import { randomBytes, randomUUID } from "node:crypto"
import test from "node:test"

import english from "../lib/i18n/messages/en.json" with { type: "json" }
import { LISTING_RULES_VERSION } from "../lib/language/listing-rules.ts"
import { JINA_EMBEDDING_VERSION } from "../lib/matching/model.ts"
import { form, ownershipFixture } from "./ownership-fixture.mjs"

const RUDE = "Some idiot moved it from the bench."
const ADVERT = { title: "Phone for sale", summary: "Galaxy A14, Rs 45,000, price negotiable." }

async function fixture(t) {
  const viewer = {}
  const f = await ownershipFixture(t, {
    "./messages/en.json": { __esModule: true, default: english },
    "@/lib/matching/runner": { kickMatching() {} },
    "@/lib/auth/viewer": {
      readViewer: async () => ({ viewer: viewer.current }),
      requireViewer: async () => viewer.current,
    },
    "@/lib/reports/photo-image": { normalizeReportPhoto: async () => Buffer.from("photo") },
    "@/lib/reports/blob": {
      photoSigningSecret: () => "secret",
      uploadReportPhoto: async (id) => ({ key: `reports/${id}/${randomUUID()}.webp`, size: 5 }),
      cleanUnusedReportPhoto: async () => {},
    },
  })
  f.env.TAG_CODE_SECRET = randomBytes(32).toString("base64url")
  const { saveReport } = f.load("app/workspace/(workspace)/(reporter)/reports/actions.ts")
  const staff = f.load("lib/staff/repository.ts")
  const { moderateReport } = f.load("app/workspace/(workspace)/staff-actions.ts")
  const as = (name) => {
    f.signIn(name)
    viewer.current = f.session.viewer
  }
  const input = (fields) => form({
    id: randomUUID(), kind: "Lost", title: "Lunch bag", summary: "Green, two boxes.", details: "",
    categoryId: f.category, zoneId: f.zone, eventAt: "2026-01-02T08:00", ...fields,
  })
  const save = async (who, fields, asDesk) => {
    as(who)
    return saveReport(input(fields), asDesk)
  }
  const check = async (id) => (await f.rows(`
    SELECT checked.outcome, checked.reasons, checked.decision, checked.rules_version AS rules, report.hidden, report.moderation_reason AS reason
    FROM equista.reports AS report LEFT JOIN equista.listing_checks AS checked
      ON (checked.report_id, checked.revision) = (report.id, report.current_revision) WHERE report.id = $1`, [id]))[0]
  const waiting = async (name = "reviewer") => (await staff.listModeration(f[name], null, 1)).reports
  const decide = async (who, id, hidden, extra = {}) => {
    as(who)
    const { reports } = await staff.listModeration(f[who], "all", 1)
    const { visibilityRevision, revision } = reports.find((report) => report.id === id)
    return moderateReport({}, form({ id, hidden, quick: "1", visibilityRevision, revision, ...extra }))
  }
  const notices = (id) => f.rows(
    "SELECT recipient_id AS who, kind FROM equista.notifications WHERE href LIKE '%' || $1 ORDER BY created_at", [id])
  return { ...f, as, save, check, waiting, decide, notices, saveReport, staff }
}

test("every way to create or edit a listing is checked", async (t) => {
  const f = await fixture(t)
  await t.test("lost and found forms: flagged stays visible, clear abuse and adverts are hidden", async () => {
    for (const [who, kind] of [["owner", "Lost"], ["finder", "Found"]]) {
      const rude = await f.save(who, { kind, summary: RUDE })
      assert.deepEqual(await f.check(rude.id), {
        outcome: "flagged", reasons: ["insult"], decision: null, rules: LISTING_RULES_VERSION, hidden: false, reason: null,
      })
      const advert = await f.save(who, { kind, ...ADVERT })
      assert.equal(advert.ok, true, "it is saved")
      const { outcome, reasons, hidden, reason } = await f.check(advert.id)
      assert.deepEqual([outcome, reasons, hidden, reason], ["hidden", ["selling"], true, "automatic-check"])
      assert.equal((await f.save(who, { kind })).ok, true)
    }
    const { getOwnedReport } = f.load("lib/reports/repository.ts")
    const [{ id }] = await f.waiting()
    const { held } = await getOwnedReport(f.finder, id) ?? await getOwnedReport(f.owner, id)
    assert.equal(held, true)
  })
  await t.test("a phone number is refused before anything is saved", async () => {
    const id = randomUUID()
    const refused = await f.save("owner", { id, summary: "Call 077 123 4567" })
    assert.match(refused.error.fields.summary, /“077 123 4567”/)
    assert.equal((await f.rows("SELECT 1 FROM equista.reports WHERE id = $1", [id])).length, 0)
  })
  await t.test("photo-only reports are checked and clear", async () => {
    const file = new File([Buffer.from([1])], "a.webp", { type: "image/webp" })
    const saved = await f.save("finder", {
      kind: "Found", photoFirst: "1", photo: file, photoApprovalPresent: "1", photoApproval: JINA_EMBEDDING_VERSION,
    })
    assert.equal(saved.ok, true, JSON.stringify(saved))
    assert.equal((await f.check(saved.id)).outcome, "clear")
  })
  await t.test("an item taken in at the desk is flagged but never hidden", async () => {
    const location = randomUUID()
    await f.rows("SELECT equista.manage_desk_location($1,$2,'add','Shelf')", [f.reviewer, location])
    const saved = await f.save("reviewer", { kind: "Found", ...ADVERT, locationId: location, handedInBy: "" }, true)
    assert.equal(saved.ok, true, JSON.stringify(saved))
    const { outcome, hidden } = await f.check(saved.id)
    assert.deepEqual([outcome, hidden], ["flagged", false])
  })
  await t.test("a tag label is checked when it is made, and an old one when the tag is scanned", async () => {
    const { saveTag } = f.load("app/workspace/(workspace)/(reporter)/tags/actions.ts")
    f.as("owner")
    const make = (label) => saveTag({}, form({ operation: "create", label, categoryId: f.category, note: "" }))
    const phone = await make("Bag 077 123 4567")
    assert.match(phone.error, /“077 123 4567”/)
    assert.equal(phone.onLabel, true)
    assert.equal((await make(ADVERT.title + ", price negotiable")).onLabel, true)
    const start = performance.now()
    assert.match((await make("a.".repeat(100_000))).error, /90 characters/)
    assert.ok(performance.now() - start < 1_000, "the length is checked before the rules")
    assert.equal((await f.rows("SELECT 1 FROM equista.item_tags")).length, 0)

    const { deriveTagCode, hashTagCode } = f.load("lib/tags/code.ts")
    const tag = randomUUID()
    const code = deriveTagCode(tag, Buffer.from(f.env.TAG_CODE_SECRET, "base64url"))
    await f.rows("SELECT equista.register_item_tag($1,$2,$3,$4,$5,'',NULL)",
      [f.owner, tag, hashTagCode(code), ADVERT.title + ", price negotiable", f.category])
    const { reportTagFound } = f.load("lib/tags/repository.ts")
    const { result, reportId } = await reportTagFound(f.finder, code,
      { zoneId: f.zone, eventAt: new Date(Date.now() - 60_000).toISOString(), custody: "finder", message: "" })
    assert.equal(result, "saved")
    const { outcome, hidden } = await f.check(reportId)
    assert.deepEqual([outcome, hidden], ["flagged", false], "the owner of the tag was just sent there")
  })
})

test("staff decide once about a text, and an edited listing is checked again", async (t) => {
  const f = await fixture(t)
  const edit = (id, revision, fields) => f.save("owner", { id, revision, ...fields })
  const { id } = await f.save("owner", { summary: RUDE })
  assert.deepEqual((await f.waiting()).map((row) => [row.id, row.reasons, row.canModerate]), [[id, ["insult"], true]])
  const { getReviewCounts } = f.load("lib/claims/repository.ts")
  assert.equal((await getReviewCounts(f.reviewer)).listings, 1)

  assert.deepEqual(await f.decide("reviewer", id, "restore"), { saved: true })
  assert.equal((await f.check(id)).decision, "fine")
  assert.deepEqual(await f.waiting(), [])
  assert.equal((await getReviewCounts(f.reviewer)).listings, 0)

  assert.equal((await edit(id, "1", { summary: RUDE, details: "Blue lid" })).ok, true)
  assert.equal((await f.check(id)).decision, "fine", "the same words are not flagged again")
  assert.deepEqual(await f.waiting(), [])

  assert.equal((await edit(id, "2", ADVERT)).ok, true)
  assert.equal((await f.check(id)).hidden, true, "new words are checked again")
  assert.deepEqual((await f.notices(id)).map(({ who, kind }) => [who, kind]), [[f.owner, "report_held"]])

  assert.equal((await edit(id, "3", { summary: "Green, two boxes." })).ok, true)
  assert.equal((await f.check(id)).hidden, false, "the author repaired it without waiting")
  assert.equal((await f.notices(id)).length, 1, "and needs no message about it")

  assert.equal((await edit(id, "4", ADVERT)).ok, true)
  assert.deepEqual(await f.decide("reviewer", id, "hide"), { saved: true })
  const kept = await f.check(id)
  assert.deepEqual([kept.hidden, kept.decision, kept.reason], [true, "hide", "checked-by-staff"])
  assert.equal((await f.notices(id)).at(-1).kind, "report_hidden")
  assert.equal((await edit(id, "5", { summary: "Green, two boxes." })).ok, true)
  assert.equal((await f.check(id)).hidden, true, "only the app's own hide is undone by an edit")
})

test("only another custodian decides, and only about the text on the screen", async (t) => {
  const f = await fixture(t)
  const { id } = await f.save("owner", ADVERT)
  const version = { visibilityRevision: 2, revision: 1 }
  const { moderateReport } = f.load("app/workspace/(workspace)/staff-actions.ts")
  for (const who of ["owner", "finder", "admin"]) {
    f.as(who)
    assert.ok((await moderateReport({}, form({ id, hidden: "restore", quick: "1", ...version }))).error, who)
    assert.deepEqual((await f.staff.listModeration(f[who], null, 1)).reports, [])
  }
  const own = await f.save("reviewer", { summary: RUDE })
  assert.ok((await f.decide("reviewer", own.id, "restore")).error, "not about their own listing")
  assert.equal((await f.waiting("rival")).find((row) => row.id === own.id).canModerate, true)
  assert.match((await f.decide("rival", own.id, "restore", { revision: 9 })).error.message, /changed/i)
  assert.equal((await f.check(own.id)).decision, null)
})

test("a colleague with an older page cannot reverse a decision", async (t) => {
  const f = await fixture(t)
  const { moderateReport } = f.load("app/workspace/(workspace)/staff-actions.ts")
  const press = (who, id, hidden, visibilityRevision) => {
    f.as(who)
    return moderateReport({}, form({ id, hidden, quick: "1", visibilityRevision, revision: 1 }))
  }
  // One was hidden by the app, the other only flagged. Neither decision changes who can see it.
  for (const [text, first, second, version] of [[ADVERT, "hide", "restore", 2], [{ summary: RUDE }, "restore", "hide", 1]]) {
    const { id } = await f.save("owner", text)
    assert.deepEqual(await press("reviewer", id, first, version), { saved: true })
    assert.match((await press("rival", id, second, version)).error.message, /changed/i)
    assert.equal((await f.check(id)).hidden, first === "hide")
    assert.deepEqual(await press("rival", id, second, version + 1), { saved: true }, "after a reload it is their choice")
  }
})

test("the nightly check respects a listing that a person restored, until its words change", async (t) => {
  const f = await fixture(t)
  const { checkOldListings } = f.load("lib/reports/repository.ts")
  const restored = async () => {
    const id = await f.report(f.finder, "Found", { ...ADVERT, photo: false })
    assert.deepEqual(await f.decide("reviewer", id, "hide"), { saved: true })
    assert.deepEqual(await f.decide("reviewer", id, "restore"), { saved: true })
    return id
  }
  const [kept, edited, sameWords] = [await restored(), await restored(), await restored()]
  await f.report(f.finder, "Found", { ...ADVERT, summary: "Other phone, Rs 1,000" }, edited, 1)
  await f.report(f.finder, "Found", { ...ADVERT, details: "Blue lid" }, sameWords, 1)
  assert.equal(await checkOldListings(25), 3)
  for (const id of [kept, sameWords]) {
    const { hidden, decision } = await f.check(id)
    assert.deepEqual([hidden, decision], [false, "fine"])
  }
  assert.equal((await f.check(edited)).hidden, true)
  assert.deepEqual((await f.waiting()).map(({ id }) => id), [edited])
})

test("automatic hiding is quiet for others, keeps promises and leaves no words behind", async (t) => {
  const f = await fixture(t)
  const lost = await f.save("owner", {})
  const found = await f.save("finder", { kind: "Found" })
  await f.match(lost.id, found.id)
  await f.save("owner", { id: lost.id, revision: "1", ...ADVERT })
  const people = await f.rows("SELECT DISTINCT recipient_id AS who FROM equista.notifications")
  assert.deepEqual(people, [{ who: f.owner }])
  const jobs = await f.rows("SELECT state::text FROM equista.matching_jobs WHERE report_id = $1 AND revision = 2", [lost.id])
  assert.deepEqual([...new Set(jobs.map(({ state }) => state))], ["paused"])
  const { events } = await f.staff.listAuditEvents(f.admin)
  const automatic = events.find(({ action }) => action === "listing_checked")
  assert.equal(automatic.actor, null)
  assert.deepEqual(automatic.outcome, { outcome: "hidden", reasons: "selling", rules: LISTING_RULES_VERSION, revision: 2 })
  assert.doesNotMatch(JSON.stringify(events), /Galaxy|45,000|for sale/)
})

test("old listings are checked once, a few at a time, and an approved claim is left to a person", async (t) => {
  const f = await fixture(t)
  const claimed = await f.report(f.finder, "Found", { ...ADVERT, photo: false })
  const claim = randomUUID()
  await f.rows(`SELECT equista.submit_claim($1,$2,$3,NULL,NULL,NULL,decode(repeat('aa',17),'hex'),substring(uuid_send($2::uuid) for 12),1)`,
    [f.owner, claim, claimed])
  await f.rows(`SELECT equista.decide_claim($1,$2,'approve','Checked',1,NULL,false,decode(repeat('07',32),'hex'))`, [f.reviewer, claim])
  assert.equal(await f.value("SELECT status::text FROM equista.claims WHERE id = $1", [claim]), "Approved")
  const old = await f.report(f.finder, "Found", { ...ADVERT, photo: false })
  const plain = await f.report(f.finder, "Found", { photo: false })

  const { checkOldListings } = f.load("lib/reports/repository.ts")
  assert.equal(await checkOldListings(2), 2)
  assert.deepEqual([(await f.check(claimed)).outcome, (await f.check(claimed)).hidden], ["flagged", false])
  assert.equal((await f.check(old)).hidden, true)
  assert.equal((await f.check(plain)).outcome, null)
  assert.equal(await checkOldListings(2), 1)
  assert.equal(await checkOldListings(2), 0)
})

test("the second opinion sees only public text, can only flag, and may fail", async (t) => {
  const f = await fixture(t)
  const { secondOpinion } = f.load("lib/reports/second-opinion.ts")
  const text = { title: "Bag", summary: "Public words" }
  const answer = (flagged, categories) => async () =>
    Response.json({ model: "omni-moderation-2024-09-26", results: [{ flagged, categories }] })
  assert.equal(await secondOpinion("k", text, answer(false, { hate: false })), null)
  assert.deepEqual(await secondOpinion("k", text, answer(true, { hate: true, harassment: true, "sexual/minors": true, "self-harm": true, violence: false })),
    { version: "omni-moderation-2024-09-26", reasons: ["insult", "sexual", "other"] })
  t.mock.method(console, "warn", () => {})
  for (const broken of [
    async () => { throw new Error("offline") }, async () => new Response("no", { status: 500 }), async () => Response.json({}),
  ]) assert.equal(await secondOpinion("k", text, broken), null)

  const sent = []
  t.mock.method(globalThis, "fetch", async (url, { body, headers }) => {
    sent.push({ url, body: JSON.parse(body), headers })
    return answer(true, { harassment: true })()
  })
  const settled = async (id) => {
    for (let i = 0; i < 50 && (await f.check(id)).outcome === "clear"; i++) await new Promise((done) => setTimeout(done, 10))
    return f.check(id)
  }
  await f.save("owner", {})
  assert.equal(sent.length, 0, "nothing is sent without a key")
  f.env.OPENAI_API_KEY = "test-key"
  const { id } = await f.save("owner", { details: "Secret mark" })
  const { outcome, hidden, rules } = await settled(id)
  assert.deepEqual([outcome, hidden, rules], ["flagged", false, "omni-moderation-2024-09-26"])
  assert.deepEqual(sent.map(({ url, body }) => [url, body]), [[
    "https://api.openai.com/v1/moderations", { model: "omni-moderation-latest", input: "Lunch bag\nGreen, two boxes." },
  ]])
  await f.save("owner", { summary: RUDE })
  assert.equal(sent.length, 1, "text our rules stopped is not sent")

  await f.decide("reviewer", id, "restore")
  await f.save("owner", { id, revision: "1", details: "Other mark" })
  await new Promise((done) => setTimeout(done, 50))
  assert.equal((await f.waiting()).some((row) => row.id === id), false, "approved words are not flagged again")
})
