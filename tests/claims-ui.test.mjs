import assert from "node:assert/strict"
import { randomUUID } from "node:crypto"
import { existsSync, readFileSync } from "node:fs"
import { createRequire, registerHooks } from "node:module"
import { dirname, resolve } from "node:path"
import test from "node:test"
import { fileURLToPath, pathToFileURL } from "node:url"
import { createElement } from "react"
import { prerenderToNodeStream } from "react-dom/static"
import { renderToStaticMarkup } from "react-dom/server"
import ts from "typescript"

import { createTranslator } from "../lib/i18n/messages.ts"
import { compareAnswer } from "../lib/ownership/compare.ts"
import { form, ownershipFixture } from "./ownership-fixture.mjs"

// Renders the real components without a Next.js server. Only the server-side entry points
// (session language, server actions, router) are replaced.
const root = fileURLToPath(new URL("../", import.meta.url))
const stubs = {
  "server-only": "",
  "next/navigation": "exports.useRouter = () => ({ refresh() {} }); exports.notFound = () => { throw new Error('not found') }",
  "@/lib/i18n/server": "const { createTranslator } = require('@/lib/i18n/messages'); exports.getTranslator = async () => createTranslator('en')",
  "@/lib/db": "exports.getDatabase = () => { throw new Error('no database here') }",
  "@/app/workspace/(workspace)/claim-actions":
    "for (const name of ['submitClaim', 'decideClaim', 'withdrawClaim', 'confirmApproval', 'recordHandover', 'regenerateHandoverCode', 'receiveDeskItem', 'closeReturnedReport']) exports[name] = async () => ({})",
}
const hooks = registerHooks({
  resolve(id, context, next) {
    if (Object.hasOwn(stubs, id)) return { url: "stub:" + encodeURIComponent(id), format: "commonjs", shortCircuit: true }
    const local = id.startsWith(".") && context.parentURL?.startsWith("file:") && !context.parentURL.includes("/node_modules/")
    if (id.startsWith("@/") || local) {
      const base = local ? resolve(dirname(fileURLToPath(context.parentURL)), id) : resolve(root, id.slice(2))
      for (const extension of ["", ".tsx", ".ts"]) {
        const file = base + extension
        if (/\.(?:tsx?|css|json)$/.test(file) && existsSync(file))
          return { url: pathToFileURL(file).href, format: file.endsWith(".json") ? "json" : "commonjs", shortCircuit: true }
      }
    }
    return next(id, context)
  },
  load(url, context, next) {
    if (url.startsWith("stub:"))
      return { shortCircuit: true, format: "commonjs", source: stubs[decodeURIComponent(url.slice(5))] }
    if (/@phosphor-icons\/react\/dist\/.*\.cjs\.js$/.test(url))
      return { shortCircuit: true, format: "commonjs", source: readFileSync(new URL(url), "utf8") }
    if (url.startsWith("file:") && !url.includes("/node_modules/")) {
      const source = () => readFileSync(new URL(url), "utf8")
      if (url.endsWith(".css"))
        return {
          shortCircuit: true, format: "commonjs",
          source: "module.exports=" + JSON.stringify(Object.fromEntries(
            Array.from(source().matchAll(/\.([A-Za-z][\w-]*)/g), ([, name]) => [name, name])
          )),
        }
      if (/\.tsx?$/.test(url))
        return {
          shortCircuit: true, format: "commonjs",
          source: ts.transpileModule(source(), {
            compilerOptions: {
              jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.CommonJS,
              target: ts.ScriptTarget.ES2022, esModuleInterop: true,
            },
          }).outputText,
        }
    }
    return next(url, context)
  },
})
const require = createRequire(pathToFileURL(resolve(root, "entry.cjs")))
const { NewClaimForm } = require("./components/workspace/claims-new-form.tsx")
const { ClaimScreen } = require("./components/workspace/claims-detail.tsx")
const { AnswerTable, ReviewScreen } = require("./components/workspace/claims-review.tsx")
const { ClaimsScreen } = require("./components/workspace/claims.tsx")
const { HandoverForm } = require("./components/workspace/desk-handover-form.tsx")
const { CLAIM_COLORS, answerText } = require("./components/workspace/claims-answers.ts")
hooks.deregister()

const { t } = createTranslator("en")
async function render(component, props) {
  const { prelude } = await prerenderToNodeStream(createElement(component, props))
  let html = ""
  for await (const chunk of prelude) html += chunk
  return html
}
const has = (html, text) => html.includes(text.replaceAll("'", "&#x27;"))

const found = {
  id: "found", kind: "Found", title: "Brown wallet", summary: "Left near the stairs",
  categoryId: "c", categoryName: "Accessories", zoneId: "z", zoneName: "Library", eventDate: "2026-12-20",
}
const answers = [
  { id: "a", question: "What colour is the lining?", answer: "Green", expected: "Green", verdict: "hidden", bits: 2.58 },
  { id: "b", question: "How many coins are inside?", answer: "3", expected: "3", verdict: "prior", bits: 3.17 },
  { id: "c", question: "Which handle does it have?", answer: "Strap", expected: "Strap", verdict: "public", bits: 0 },
  { id: "d", question: "Which animal is in the photo?", answer: "Cat", expected: "SECRET-DOG", verdict: "wrong", bits: -2.9 },
  { id: "e", question: "Which letters are inside?", answer: null, expected: "SECRET-NP", verdict: "unsure", bits: -0.25 },
  { id: "f", question: "How many keys are inside?", answer: "2 to 4", expected: "SECRET-3", verdict: "compare", bits: 0 },
  { id: "g", question: "Is the zip broken?", answer: "No", expected: "No", verdict: "hidden", bits: 0.85 },
]
const claim = {
  id: "claim", title: found.title, status: "Pending", claimantName: "Sahan Fernando", reviewConflict: false,
  at: "2026-12-22T05:00:00Z", band: "strong", found, foundRevision: 1, lost: null, reason: null,
  foundDetails: "SECRET-NOTES", claimantOwnsTag: false, foundHidden: false, foundStatus: "Open", deskPlace: null,
  canApprove: true, linkedLostVerified: false, handovers: [], evidence: "Brown wallet with a torn corner",
  submittedAnswers: answers.map(({ question, answer }) => ({ question, answer })), answersUnavailable: false,
  assessment: {
    version: "ownership-v1", band: "strong", bits: 5.2, attempt: 1, answers,
    statement: { publicTerms: ["brown", "wallet"], newTerms: ["torn", "corner"] },
  },
  signals: [
    { kind: "recent_rejections", count: 2 },
    { kind: "lost_report_after_listing", hours: 72 },
    { kind: "competing_claims", count: 1 },
  ],
  foundPhoto: null, lostPhoto: null, instant: null,
}
const verdictKeys = ["Prior", "Hidden", "Public", "Compare", "Easy", "Wrong", "Unsure"].map((name) => "reviewing.verdict" + name)

test("claim form: every question can be answered or marked as not sure without JavaScript", async () => {
  const questions = [
    { id: "q1", kind: "choice", question: "Which sticker is on the back?", options: ["Star", "Heart"] },
    { id: "q2", kind: "color", question: "What colour is the lining?", options: [] },
    { id: "q3", kind: "number", question: "How many dents are there?", options: [] },
    { id: "q4", kind: "text", question: "Which letters are inside?", options: [] },
  ]
  const html = renderToStaticMarkup(createElement(NewClaimForm, {
    id: "new", source: { foundId: "found", sourceId: null, candidateId: null }, questions,
    lostReports: [{ id: "lost", title: "My wallet", eventDate: "2026-12-19" }],
  }))
  for (const { id, question } of questions) {
    assert.ok(html.includes(`name="answer:${id}"`), id)
    assert.ok(html.includes(`name="unsure:${id}"`), id)
    assert.ok(html.includes(question), id)
  }
  assert.ok(html.includes('name="evidence"') && html.includes('type="submit"'))
  assert.ok(!html.includes('hidden=""'), "all steps are readable before scripts run")
  assert.ok(has(html, t("claiming.notSureDetail")))
})

test("swatches: the scoring understands every colour and only swatches are translated", () => {
  for (const { value } of CLAIM_COLORS)
    for (const expected of CLAIM_COLORS)
      assert.equal(
        compareAnswer({ id: "x", kind: "color", question: "Colour?", answers: [expected.value], options: [], source: "finder" }, value).right,
        value === expected.value, value + " / " + expected.value
      )
  const sinhala = createTranslator("si").t
  assert.notEqual(answerText(sinhala, "Blue"), "Blue")
  assert.equal(answerText(sinhala, "Blue star"), "Blue star")
})

test("claimant page: never shows the band, verdicts, expected answers, notes or signals", async () => {
  for (const status of ["Pending", "Approved", "Rejected", "Withdrawn", "Handed over"]) {
    const html = await render(ClaimScreen, {
      claim: { ...claim, status, reason: status === "Rejected" ? "Please bring a receipt." : null },
      decisions: [], code: null,
    })
    for (const { question } of answers) assert.ok(html.includes(question), status)
    assert.ok(has(html, t("claiming.notSure")))
    for (const secret of ["SECRET", t("ui.evidenceStrong"), "eq-band", "data-verdict", t("reviewing.goodToKnow"), t("reviewing.newWords"), ...verdictKeys.map((key) => t(key)).filter((text) => text !== t("reviewing.verdictUnsure"))])
      assert.ok(!has(html, secret), status + ": " + secret)
    assert.equal(html.includes("Please bring a receipt."), status === "Rejected")
  }
})

test("claimant list: a band on the claim is not rendered", async () => {
  const props = { claims: [claim], items: new Map(), status: null, page: 1, hasMore: false }
  assert.ok(!has(await render(ClaimsScreen, props), t("ui.evidenceStrong")))
  assert.ok(has(await render(ClaimsScreen, { ...props, staff: true }), t("ui.evidenceStrong")))
})

test("review page: verdicts in words, both word lists, signals and other claims", async () => {
  const rivals = [{ id: "rival", status: "Pending", claimantName: "Nethmi Perera", at: claim.at, band: "weak" }]
  const html = await render(ReviewScreen, { claim, rivals })
  for (const key of [...verdictKeys, "ui.evidenceStrong", "reviewing.bandStrong", "reviewing.aid", "reviewing.newWords", "reviewing.publicWords"])
    assert.ok(has(html, t(key)), key)
  for (const text of ["SECRET-DOG", "SECRET-NOTES", "torn", "/workspace/review/rival", "Nethmi Perera"]) assert.ok(html.includes(text), text)
  assert.ok(has(html, t("reviewing.signalRejections", { count: 2 })))
  assert.ok(has(html, t("reviewing.signalLateDays", { count: 3 })))
  assert.ok(has(html, t("reviewing.othersTitle")))
  for (const [key, values] of [["provedSome", { count: 2, total: 7 }], ["differentOne", { question: answers[3].question }], ["rivals", { count: 1 }]])
    assert.ok(has(html, t("reviewing.summary." + key, values)), key)
  assert.ok(html.includes('id="decision"') && html.includes('value="approve"') && html.includes('value="reject"'))
})

test("review page: no band without questions, nothing to decide with a conflict", async () => {
  const free = await render(ReviewScreen, {
    claim: { ...claim, assessment: { ...claim.assessment, answers: [], band: "none", bits: 0 } }, rivals: [],
  })
  assert.ok(has(free, t("reviewing.noQuestions")))
  assert.ok(!has(free, t("ui.evidenceNone")) && !free.includes("eq-band"))
  const early = await render(ReviewScreen, {
    claim: {
      ...claim, assessment: { ...claim.assessment, answers: [], band: "none", bits: 0 },
      signals: [{ kind: "sent_before_questions" }, { kind: "may_know_details" }],
    }, rivals: [],
  })
  assert.ok(has(early, t("reviewing.earlyClaim")) && !has(early, t("reviewing.noQuestions")))
  assert.ok(has(early, t("reviewing.signalMayKnow")))

  const conflict = await render(ReviewScreen, {
    claim: { ...claim, reviewConflict: true, band: null, assessment: null, signals: [], foundDetails: null }, rivals: [],
  })
  assert.ok(has(conflict, t("reviewing.conflictTitle")))
  assert.ok(!conflict.includes('id="decision"'))
})

test("automatic approval: the claimant sees no rival, staff see why, and a rival asks for a decision", async () => {
  const automatic = { ...claim, status: "Approved", deskPlace: "Shelf A", reason: "Approved automatically by rules.", instant: "open" }
  const code = { pin: "123456", token: "a".repeat(32), expiresAt: "2027-01-05T10:00:00Z" }
  const mine = await render(ClaimScreen, { claim: automatic, decisions: [], code, submitted: true })
  assert.ok(mine.includes("123456") && has(mine, t("claiming.eventInstant")))
  assert.ok(!has(mine, t("claiming.eventApproved")) && !mine.includes("by rules"))

  const open = await render(ReviewScreen, { claim: automatic, rivals: [] })
  assert.ok(has(open, t("reviewing.instantTitle")) && has(open, t("reviewing.instantFacts")) && has(open, t("reviewing.handOver")))
  assert.ok(!has(open, t("reviewing.confirmApproval")))

  const contested = await render(ReviewScreen, { claim: { ...automatic, instant: "contested" }, rivals: [] })
  assert.ok(has(contested, t("reviewing.contestedDetail")) && has(contested, t("reviewing.confirmApproval")))
  assert.ok(!has(contested, t("reviewing.handOver")) && contested.includes('value="revoke"'))
  const hidden = await render(ReviewScreen, {
    claim: { ...automatic, instant: "contested", reviewConflict: true, assessment: null, signals: [] }, rivals: [],
  })
  assert.ok(!has(hidden, t("reviewing.confirmApproval")))
  for (const instant of ["open", "contested", "confirmed", null])
    for (const status of ["Approved", "Handed over"]) {
      const html = await render(ReviewScreen, {
        claim: { ...automatic, status, instant, reason: null, reviewConflict: true, assessment: null, signals: [] }, rivals: [],
      })
      assert.ok(has(html, t("reviewing.conflictTitle")) && !has(html, t("reviewing.instantFacts")), instant + status)
    }
  const closedAnswers = await render(ReviewScreen, {
    claim: { ...automatic, answersUnavailable: true, assessment: null, signals: [{ kind: "tag_of_another" }] }, rivals: [],
  })
  assert.ok(!has(closedAnswers, t("reviewing.instantFacts")), "a custodian who once claimed it")
  assert.ok(has(closedAnswers, t("reviewing.signalOtherTag")))

  const confirmed = await render(ReviewScreen, { claim: { ...automatic, instant: "confirmed" }, rivals: [] })
  assert.ok(has(confirmed, t("reviewing.instantConfirmed")) && has(confirmed, t("reviewing.approvedTitle")))

  const list = (instant, staff) => render(ClaimsScreen, {
    claims: [{ ...automatic, instant }], items: new Map(), status: null, page: 1, hasMore: false, staff,
  })
  assert.ok(has(await list("open", true), t("reviewing.instantTitle")))
  assert.ok(has(await list("contested", true), t("reviewing.check")))
  assert.ok(!has(await list("confirmed", true), t("reviewing.instantTitle")))

  const blocked = await render(ReviewScreen, {
    claim: { ...claim, canApprove: false },
    rivals: [{ id: "rival", status: "Approved", claimantName: "Nethmi Perera", at: claim.at, band: "strong" }],
  })
  assert.ok(has(blocked, t("reviewing.cannotApproveRival")))
})

test("handover of an automatic approval: the answers and a box to tick come before the PIN", () => {
  const show = (table) => renderToStaticMarkup(createElement(HandoverForm, {
    id: "claim", name: "Nethmi", attempt: "attempt", initialAt: "2026-12-25T10:00", codeState: "ready", answers: table,
  }))
  const html = show(createElement(AnswerTable, { answers, t }))
  assert.ok(html.indexOf("SECRET-DOG") < html.indexOf('name="compared"') && html.indexOf('name="compared"') < html.indexOf('name="pin"'))
  assert.ok(!show(null).includes('name="compared"'))
})

test("handover: a locked or expired PIN offers a new one instead of the PIN field", () => {
  const show = (codeState) => renderToStaticMarkup(createElement(HandoverForm, {
    id: "claim", name: "Nethmi", attempt: "attempt", initialAt: "2026-12-25T10:00", codeState,
  }))
  assert.ok(show("ready").includes('name="pin"'))
  for (const state of ["locked", "expired"]) {
    const html = show(state)
    assert.ok(!html.includes('name="pin"'), state)
    assert.ok(has(html, t(`handing.${state}Title`)) && has(html, t("handing.newPin")), state)
  }
})

test("approved claim: wait for the item, then collect it; a returned claim can close the lost report", async () => {
  const code = { pin: "123456", token: "a".repeat(32), expiresAt: "2027-01-05T10:00:00Z" }
  const lost = { id: "lost", title: "My wallet", revision: 1, status: "Open", hidden: false }
  const show = (changes) => render(ClaimScreen, { claim: { ...claim, ...changes }, decisions: [], code })
  const review = (changes) => render(ReviewScreen, { claim: { ...claim, ...changes }, rivals: [] })

  const waiting = await show({ status: "Approved" })
  assert.ok(has(waiting, t("claiming.heroWaiting")) && has(waiting, t("claiming.eventArrives")))
  assert.ok(!has(waiting, t("claiming.heroApproved")))
  assert.ok(waiting.indexOf("<details") < waiting.indexOf("123456"), "the PIN stays available, folded")
  assert.ok(has(await review({ status: "Approved" }), t("receiving.notHereTitle")))

  const ready = await show({ status: "Approved", deskPlace: "Shelf A" })
  assert.ok(has(ready, t("claiming.heroApproved")) && has(ready, t("receiving.keptIn", { place: "Shelf A" })))
  assert.ok(!has(ready, t("claiming.heroWaiting")))
  assert.ok(has(await review({ status: "Approved", deskPlace: "Shelf A" }), t("reviewing.approvedTitle")))

  assert.ok(has(await show({ status: "Handed over", lost }), t("claiming.backClose")))
  const closed = await show({ status: "Handed over", lost: { ...lost, status: "Closed" } })
  assert.ok(has(closed, t("claiming.backClosed")) && !has(closed, t("claiming.backClose")))
  assert.ok(!has(await show({ status: "Approved", lost }), t("claiming.backClose")))
  assert.ok((await review({ lost })).includes('name="sameItem"'))
  assert.ok(!(await review({})).includes('name="sameItem"'))
})

test("claim actions: the same-item question, receiving the item and closing the lost report", async (t) => {
  const f = await ownershipFixture(t)
  const actions = f.load("app/workspace/(workspace)/claim-actions.ts")
  const { getClaimDetail, getHandoverTarget } = f.load("lib/claims/repository.ts")
  const { getDeskState } = f.load("lib/desk/repository.ts")
  const place = randomUUID()
  await f.rows("INSERT INTO equista.desk_locations (id, name) VALUES ($1, 'Shelf A')", [place])
  const item = await f.report(f.finder, "Found")
  const lost = await f.report(f.owner, "Lost")
  const id = randomUUID()
  f.signIn("owner")
  await assert.rejects(actions.submitClaim({}, form({ id, foundId: item, lostId: lost, evidence: "A torn corner" })), /redirect/)

  f.signIn("reviewer")
  const decide = (fields) => actions.decideClaim({}, form({ id, foundRevision: "1", lostRevision: "1", ...fields }))
  const empty = await decide({ decision: "approve", reason: "" })
  assert.deepEqual(Object.keys(empty.error.fields).sort(), ["reason", "sameItem"])
  assert.deepEqual(Object.keys((await decide({ decision: "reject", reason: "" })).error.fields), ["reason"])
  assert.deepEqual(await decide({ decision: "approve", reason: "Checked", sameItem: "no" }), { saved: true })

  assert.equal((await getHandoverTarget(f.reviewer, id)).deskPlace, null)
  assert.deepEqual(await getDeskState(f.reviewer, item), { deskPlace: null, receivable: true })
  assert.equal(await getDeskState(f.finder, item), null)
  const receive = (locationId) => actions.receiveDeskItem({}, form({ id: item, locationId }))
  assert.ok((await receive("")).error.fields.locationId)
  assert.ok((await receive(randomUUID())).error.fields.locationId)
  f.signIn("finder")
  assert.ok((await receive(place)).error)
  f.signIn("reviewer")
  assert.deepEqual(await receive(place), { saved: true })
  assert.deepEqual(await getDeskState(f.reviewer, item), { deskPlace: "Shelf A", receivable: false })
  assert.deepEqual(await receive(place), { saved: true })
  const other = randomUUID()
  await f.rows("INSERT INTO equista.desk_locations (id, name) VALUES ($1, 'Shelf B')", [other])
  const elsewhere = await receive(other)
  assert.equal(elsewhere.elsewhere, true)
  assert.equal(elsewhere.error.message, createTranslator("en").t("errors.action.itemReceivedElsewhere"))
  assert.equal((await getDeskState(f.reviewer, item)).deskPlace, "Shelf A")
  assert.equal((await getClaimDetail(f.owner, id, "Reporter")).deskPlace, "Shelf A")

  const { getClaimantHandoverCode } = f.load("lib/desk/codes.ts")
  const { pin } = await getClaimantHandoverCode(f.owner, id)
  const handover = { id, attempt: randomUUID(), outcome: "Completed", at: "2026-12-01T10:00", note: "" }
  assert.ok((await actions.recordHandover({}, form({ ...handover, pin: "" }))).error.fields.pin)
  await assert.rejects(actions.recordHandover({}, form({ ...handover, pin })), /redirect/)

  f.signIn("owner")
  assert.equal((await getClaimDetail(f.owner, id, "Reporter")).lost.status, "Open")
  assert.deepEqual(await actions.closeReturnedReport({}, form({ id: lost, revision: "1" })), { saved: true })
  assert.equal((await getClaimDetail(f.owner, id, "Reporter")).lost.status, "Closed")
})

test("a hidden listing: a claimant keeps the words that were public when they claimed", async (t) => {
  const f = await ownershipFixture(t)
  const data = f.load("components/workspace/claims-data.ts")
  const claims = f.load("lib/claims/repository.ts")
  const { listInbox } = f.load("lib/notifications/repository.ts")
  const { submitClaim } = f.load("app/workspace/(workspace)/claim-actions.ts")
  const item = await f.report(f.finder, "Found", { title: "Lunch bag", summary: "Green, two boxes" })
  const id = randomUUID()
  f.signIn("owner")
  await assert.rejects(submitClaim({}, form({ id, foundId: item, evidence: "A torn corner" })), /redirect/)
  await f.rows("INSERT INTO equista.notifications (recipient_id, kind, title, body, href, dedupe_key) VALUES ($1,'claim_rejected','T','B',$2,'x')",
    [f.owner, "/workspace/claims/" + id])
  await f.rows("SELECT equista.withdraw_claim($1,$2)", [f.owner, id])
  await f.report(f.finder, "Found", { title: "Second words", summary: "A threat" }, item, 1)
  const read = async (actor, audience) => {
    const { title, found } = await claims.getClaimDetail(actor, id, audience)
    const { claims: [listed] } = await claims.listClaims(actor, audience)
    const { item: shown } = (await data.readClaimItems(actor, [id])).get(id)
    return [title, found.title, found.summary, listed.title, shown.title, shown.summary]
  }
  const inbox = async () => {
    const { itemTitle, itemSummary } = (await listInbox(f.owner, 1)).entries.find(({ kind }) => kind === "claim_rejected")
    return [itemTitle, itemSummary]
  }
  const words = (title, summary) => [title, title, summary, title, title, summary]
  assert.deepEqual(await read(f.owner, "Reporter"), words("Second words", "A threat"), "while it is public")
  await f.rows("UPDATE equista.reports SET hidden = true, moderation_reason = 'automatic-check' WHERE id = $1", [item])
  assert.deepEqual(await read(f.owner, "Reporter"), words("Lunch bag", "Green, two boxes"))
  assert.deepEqual(await inbox(), ["Lunch bag", "Green, two boxes"])
  assert.deepEqual(await read(f.reviewer, "Custodian"), words("Second words", "A threat"))
})

test("claim data: photos, rivals and PIN state follow who is asking", async (t) => {
  const f = await ownershipFixture(t)
  const data = f.load("components/workspace/claims-data.ts")
  const { submitClaim, decideClaim } = f.load("app/workspace/(workspace)/claim-actions.ts")
  const item = await f.report(f.finder, "Found")
  const lost = await f.report(f.owner, "Lost")
  await f.match(lost, item)
  const submit = async (name) => {
    f.signIn(name)
    const id = randomUUID()
    await assert.rejects(submitClaim({}, form({ id, foundId: item, evidence: "Private detail of " + name })), /redirect/)
    return id
  }
  const mine = await submit("owner")
  const other = await submit("impostor")
  const both = [mine, other]

  assert.equal((await data.readItemPhoto(f.owner, item)).variant, "preview")
  assert.equal(await data.readItemPhoto(f.impostor, item), null)

  const own = await data.readClaimItems(f.owner, both)
  assert.deepEqual([...own.keys()], [mine], "a claimant reads only their own claim")
  assert.deepEqual([own.get(mine).photo, own.get(mine).rivals], [null, 0])
  const staff = await data.readClaimItems(f.reviewer, both)
  assert.equal(staff.size, 2)
  assert.deepEqual([staff.get(mine).photo?.reportId, staff.get(mine).rivals], [item, 1])
  assert.equal((await data.readClaimItems(f.reviewer, [])).size, 0)

  assert.deepEqual((await data.readRivalClaims(f.reviewer, mine)).map(({ id }) => id), [other])
  for (const name of ["owner", "impostor", "finder", "admin"])
    assert.deepEqual(await data.readRivalClaims(f[name], mine), [], name)

  f.signIn("reviewer")
  assert.deepEqual(await decideClaim({}, form({ id: mine, decision: "approve", reason: "Checked", foundRevision: "1" })), { saved: true })
  assert.deepEqual((await data.readClaimDecisions(f.owner, mine)).map(({ status }) => status), ["Approved"])
  assert.deepEqual(await data.readClaimDecisions(f.impostor, mine), [])
  assert.equal((await data.readClaimItems(f.owner, both)).get(mine).photo.reportId, item)
  assert.equal(await data.readHandoverCodeState(f.reviewer, mine), "ready")
  await f.rows("UPDATE equista.handover_codes SET attempts = 5 WHERE claim_id = $1", [mine])
  assert.equal(await data.readHandoverCodeState(f.reviewer, mine), "locked")
  assert.equal(await data.readHandoverCodeState(f.owner, mine), "expired", "nothing is revealed to other people")
})
