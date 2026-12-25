// Plays the whole ownership story on the running demo (start it first with `npm run demo`):
//   node scripts/demo/rehearsal.mjs [--out .demo/rehearsal]
// A finder, an impostor, the owner and a custodian each use their own browser session. The
// script makes its own items, stops at the first wrong state and takes a screenshot of every step.
import assert from "node:assert/strict"
import { mkdir, readFile, rm } from "node:fs/promises"
import { join, resolve } from "node:path"
import { setTimeout as sleep } from "node:timers/promises"
import { parseArgs } from "node:util"

import sharp from "sharp"

import { openBrowser } from "./browser.mjs"
import { DEMO_ORIGIN } from "./hosts.mjs"

const messages = JSON.parse(
  await readFile(new URL("../../lib/i18n/messages/en.json", import.meta.url), "utf8")
)

/** The English text of a message, so new wording in the app needs no change here. */
function say(key, values = {}) {
  const text = key.split(".").reduce((part, name) => part?.[name], messages)
  assert.equal(typeof text, "string", `The app has no message ${key}. The screen was changed.`)
  return text.replace(/\{(\w+)\}/g, (_, name) => values[name])
}

const { values: options } = parseArgs({
  options: { out: { type: "string", default: ".demo/rehearsal" } },
})
const out = resolve(options.out)

// A new name for every run, so an older run can never be mistaken for this one.
const mark = "R" + (Math.floor(Date.now() / 1000) % 100_000)
const item = "Purple pencil case " + mark
const answers = {
  lining: "Green",
  count: "3",
  inside: "Red ruler and a key",
}
const inSinglish = {
  lining: "kola pata",
  count: "3",
  inside: "rathu ruler ekak, yathurak",
}
/** Added by scripts/demo/seed.mjs. */
const deskPlace = "Main desk shelf A"
const people = { impostor: "Sahan Fernando", owner: "Nethmi Perera" }

const started = Date.now()
const steps = []
/** The page somebody used last, for the screenshot of a failure. */
let active

const pathOf = (page) => page.run("location.pathname")
const textOf = (page) => page.run("(document.querySelector('main') ?? document.body).innerText")
const plain = (text) => text.replace(/\s+/g, " ").toLowerCase()

/** Capitals and line breaks can come from the styles, so neither is compared. */
async function shows(page, ...expected) {
  for (const text of expected)
    await page.until(async () => plain(await textOf(page)).includes(plain(text)), `"${text}"`, 30_000)
}

async function hides(page, who, ...secrets) {
  const text = plain(await textOf(page))
  for (const secret of secrets)
    assert(!text.includes(plain(secret)), `${who} must not see "${secret}" on ${await pathOf(page)}`)
}

async function arrives(page, pattern, description) {
  await page.until(async () => pattern.test(await pathOf(page)), description)
  await page.settle()
  return pattern.exec(await pathOf(page))[1]
}

async function step(name, page, run) {
  active = page
  const result = await run()
  const file = join(out, String(steps.length + 1).padStart(2, "0") + "-" + name.replace(/\W+/g, "-") + ".png")
  await page.screenshot(file)
  const failures = page.problems.filter((problem) => !/hydrat|hasn't mounted yet/i.test(problem))
  steps.push({ name, problems: [...new Set(failures)] })
  console.log(`ok ${String(steps.length).padStart(2)}  ${name}  (${Math.round((Date.now() - started) / 1000)} s)`)
  for (const problem of new Set(failures)) console.log("       page reported: " + problem.split("\n")[0].slice(0, 200))
  return result
}

async function choose(page, field, option) {
  await page.click(field)
  await page.click("option=" + option)
  assert.match(await page.run((id) => document.querySelector(id).innerText, field), new RegExp(option))
}

const uuid = "([0-9a-f-]{36})"
const reportPage = new RegExp(`^/workspace/reports/${uuid}$`)
const claimPage = new RegExp(`^/workspace/claims/${uuid}$`)
const next = "text=" + say("reportForm.continue")

/** A picture nobody else has, so it matches by its text and never by a seeded photo. */
async function writePhoto(file) {
  const drawing = `<svg xmlns="http://www.w3.org/2000/svg" width="900" height="700">
    <rect width="900" height="700" fill="#e9e4da"/>
    <rect x="130" y="230" width="640" height="250" rx="60" fill="#7846aa"/>
    <rect x="130" y="290" width="640" height="14" fill="#4b2a70"/>
    <circle cx="700" cy="297" r="22" fill="#f0c94b"/>
    <text x="700" y="640" font-size="28" fill="#b9b2a5">${mark}</text></svg>`
  await sharp(Buffer.from(drawing)).jpeg().toFile(file)
}

async function reportFound(page, photo) {
  await page.goto("/workspace/reports/new?kind=Found")
  await page.upload("main input[type=file]", photo)
  await page.click("text=" + say("photoField.consentTitle"))
  assert(await page.run(() => document.querySelector("main input[type=checkbox]").checked), "The photo consent is not ticked")
  await page.click(next)
  await page.type("#report-title", item)
  await choose(page, "#report-category", "Stationery")
  await choose(page, "#report-zone", "Student Canteen")
  await page.click("text=" + say("reportForm.publish"))
  return arrives(page, new RegExp(`^/workspace/reports/new/${uuid}$`), "the page after saving a found item")
}

/** The page offers three questions that suit a pencil case. The finder only answers them. */
async function writeQuestions(page) {
  for (const [idea, answer] of [
    ["lining", answers.lining],
    ["number", answers.count],
    ["inside", answers.inside],
  ]) {
    const question = say("secretQuestions.ideas." + idea)
    const field = await page.run((text) => {
      const shown = [...document.querySelectorAll("main textarea")].find(({ value }) => value === text)
      return shown?.closest("li").querySelector("input").id
    }, question)
    assert(field, `The form does not offer the question "${question}"`)
    await page.type(`main input[id="${field}"]`, answer)
  }
  await page.click("text=" + say("secretQuestions.save"))
  await shows(page, say("reportForm.nextTitle"))
}

async function reportLost(page) {
  await page.goto("/workspace/reports/new?kind=Lost")
  await page.type("#report-title", "Purple pencil case")
  await choose(page, "#report-category", "Stationery")
  await page.click(next)
  await page.click("text=" + say("reportForm.yesterday"))
  await choose(page, "#report-zone", "Student Canteen")
  await page.click(next)
  await page.click("text=" + say("reportForm.publish"))
  return arrives(page, reportPage, "the saved lost report")
}

/** Matching runs in the background, so ask again until it is done. */
async function openMatch(page, reportId) {
  const wanted = item.toLowerCase()
  const end = Date.now() + 120_000
  while (Date.now() < end) {
    const href = await page.run((title) => {
      const link = [...document.querySelectorAll("main a[href*='/matches/']")].find(
        (element) => element.innerText.trim().toLowerCase() === title
      )
      return link?.getAttribute("href") ?? null
    }, wanted)
    if (href) return page.goto(href)
    await sleep(3000)
    await page.goto("/workspace/reports/" + reportId)
  }
  throw new Error(`The impostor's report was not matched with "${item}" within 2 minutes`)
}

/** Reads the photo the server sent, not how it looks on the page. */
async function photoOf(page, reportId) {
  return page.run(async (id) => {
    const image = [...document.images].find((element) => element.currentSrc.includes(`/api/reports/${id}/photo`))
    if (!image) return null
    const response = await fetch(image.currentSrc)
    if (!response.ok) return { status: response.status }
    const bitmap = await createImageBitmap(await response.blob())
    const canvas = new OffscreenCanvas(bitmap.width, bitmap.height)
    const context = canvas.getContext("2d")
    context.drawImage(bitmap, 0, 0)
    const { data } = context.getImageData(0, 0, bitmap.width, bitmap.height)
    let color = 0
    for (let at = 0; at < data.length; at += 4)
      color = Math.max(color, Math.abs(data[at] - data[at + 1]), Math.abs(data[at + 1] - data[at + 2]))
    return { status: response.status, width: bitmap.width, color }
  }, reportId)
}

/** Answers by the text of each question, because their order is up to the app. */
async function answerQuestions(page, given) {
  const questions = {
    [say("secretQuestions.ideas.lining")]: given.lining,
    [say("secretQuestions.ideas.number")]: given.count,
    [say("secretQuestions.ideas.inside")]: given.inside,
  }
  const shown = "main form section:not([hidden])"
  for (let count = 0; count < 3; count++) {
    const question = await page.run((selector) => document.querySelector(selector + " h2").innerText, shown)
    assert(question in questions, `The claim form asked something unexpected: "${question}"`)
    const answer = questions[question]
    delete questions[question]
    if (answer === null) await page.click(`${shown} input[type=checkbox][name^='unsure:']`)
    else await page.type(`${shown} input[name^='answer:']:not([type=radio])`, answer)
    await page.click("text=" + say("claiming.next"))
  }
}

async function sendClaim(page, statement) {
  if (statement) await page.type("main textarea[name=evidence]", statement)
  await page.click("text=" + say("claiming.next"))
  await shows(page, say("claiming.checkTitle"))
  await page.click("text=" + say("claiming.send"))
  const id = await arrives(page, claimPage, "the claim that was sent")
  await shows(page, say("claiming.heroPending"))
  return id
}

const secretsOfStaff = [
  answers.inside,
  say("ui.evidenceNone"), say("ui.evidenceWeak"), say("ui.evidenceMixed"), say("ui.evidenceStrong"),
  say("reviewing.verdictWrong") + "\n", say("reviewing.expected"),
]

async function main() {
  await fetch(DEMO_ORIGIN + "/workspace/sign-in", { signal: AbortSignal.timeout(60_000) }).catch(() => {
    throw new Error(`The demo does not answer at ${DEMO_ORIGIN}. Start it with: npm run demo`)
  })
  await rm(out, { recursive: true, force: true })
  await mkdir(out, { recursive: true })
  const photo = join(out, "pencil-case.jpg")
  await writePhoto(photo)

  const browser = await openBrowser()
  /** What to take back if the run stops half way. The newest comes first. */
  const undo = []
  try {
    const [finder, impostor, owner, custodian] = await Promise.all(
      ["finder", "impostor", "owner", "custodian"].map(async (as) =>
        (await browser.session({ as })).page()
      )
    )
    const cancelReport = async (page, id) => {
      await page.goto("/workspace/reports/" + id)
      await page.click("text=" + say("reports.finishCancel"))
      await page.click("text=" + say("reports.cancelReport"))
      await shows(page, say("reports.reportStatusUpdated"))
    }
    const withdrawClaim = async (page, id) => {
      await page.goto("/workspace/claims/" + id)
      await page.click("text=" + say("claiming.changedMind"))
      await page.click("text=" + say("claims.withdrawClaim"))
      await page.click("text=" + say("claims.withdrawClaim"))
      await shows(page, say("claiming.heroWithdrawn"))
    }

    const foundId = await step("finder reports the item", finder, () => reportFound(finder, photo))
    undo.unshift(() => cancelReport(finder, foundId))
    await step("finder writes secret questions", finder, () => writeQuestions(finder))

    const lostId = await step("impostor posts a vague lost report", impostor, () => reportLost(impostor))
    undo.unshift(() => cancelReport(impostor, lostId))
    await step("impostor sees only a blurred photo", impostor, async () => {
      await openMatch(impostor, lostId)
      const seen = await photoOf(impostor, foundId)
      assert.equal(seen?.status, 200, "The match page has no photo of the found item")
      assert(seen.width <= 320 && seen.color <= 2, `The impostor got a clear photo: ${JSON.stringify(seen)}`)
      await hides(impostor, "The impostor", answers.inside)
    })
    const falseClaim = await step("impostor guesses", impostor, async () => {
      await impostor.click("text=" + say("matches.claimAction"))
      await impostor.until(async () => (await pathOf(impostor)) === "/workspace/claims/new", "the claim form")
      await impostor.settle()
      await hides(impostor, "The impostor", answers.inside)
      await answerQuestions(impostor, { lining: "Black", count: "5", inside: null })
      const id = await sendClaim(impostor, "It is my purple pencil case. I lost it at the canteen.")
      await hides(impostor, "The impostor", ...secretsOfStaff)
      return id
    })
    undo.unshift(() => withdrawClaim(impostor, falseClaim))

    await step("owner searches in Singlish", owner, async () => {
      await owner.goto("/workspace/search?q=" + encodeURIComponent("dam pata pencil case eka"))
      await owner.click(`main a[href*="${foundId}"]`)
      await arrives(owner, new RegExp(`^/workspace/search/${uuid}$`), "the found item")
      await shows(owner, item)
      assert.equal(await photoOf(owner, foundId), null, "The public page must not show the photo")
    })
    const trueClaim = await step("owner answers in Singlish", owner, async () => {
      await owner.click("text=" + say("search.thisIsMine"))
      await owner.until(async () => (await pathOf(owner)) === "/workspace/claims/new", "the claim form")
      await owner.settle()
      await answerQuestions(owner, inSinglish)
      const id = await sendClaim(owner, "mage pencil case eka. canteen eke thibba.")
      await hides(owner, "The owner", ...secretsOfStaff)
      return id
    })
    const withdrawTrueClaim = () => withdrawClaim(owner, trueClaim)
    undo.unshift(withdrawTrueClaim)

    await step("custodian sees two claims in the queue", custodian, async () => {
      await custodian.goto("/workspace/review")
      for (const id of [falseClaim, trueClaim])
        assert(
          await custodian.run((claim) => Boolean(document.querySelector(`main a[href$="${claim}"]`)), id),
          "A claim is missing from the queue"
        )
    })
    await step("custodian sees that the impostor proved nothing", custodian, async () => {
      await custodian.goto("/workspace/review/" + falseClaim)
      await shows(
        custodian,
        say("reviewing.claimedBy", { name: people.impostor }),
        say("reviewing.bandNone"), say("reviewing.verdictWrong"), answers.inside
      )
    })
    await step("custodian sees strong evidence from the owner", custodian, async () => {
      await custodian.goto("/workspace/review/" + trueClaim)
      await shows(
        custodian,
        say("reviewing.claimedBy", { name: people.owner }),
        say("reviewing.bandStrong"), say("reviewing.verdictHidden"), inSinglish.inside, people.impostor
      )
    })
    await step("custodian approves the owner", custodian, async () => {
      await custodian.click("text=" + say("reviewing.phraseMatch"))
      await custodian.click("text=" + say("claims.approveClaim"))
      await custodian.click("text=" + say("claims.approveClaim"))
      await shows(custodian, say("receiving.notHereTitle"))
    })
    undo[undo.indexOf(withdrawTrueClaim)] = async () => {
      await custodian.goto("/workspace/review/" + trueClaim)
      await custodian.click("text=" + say("reviewing.takeBack"))
      await custodian.click("text=" + say("reviewing.phraseMistake"))
      await custodian.click("text=" + say("claims.revokeAndReject"))
      await custodian.click("text=" + say("claims.revokeAndReject"))
      await shows(custodian, say("reviewing.rejectedTitle"))
    }
    await step("finder is asked to bring the item", finder, async () => {
      await finder.goto("/workspace/inbox")
      await shows(finder, say("inbox.events.itemWanted.title"), item)
    })
    await step("owner is told to wait", owner, async () => {
      await owner.goto("/workspace/claims/" + trueClaim)
      await shows(owner, say("claiming.heroWaiting"))
    })
    await step("custodian receives the item", custodian, async () => {
      await custodian.goto(`/workspace/review/${trueClaim}/handover`)
      await custodian.click("text=" + deskPlace)
      await custodian.click("text=" + say("receiving.submit"))
      await shows(custodian, say("handing.pinLabel"), say("receiving.keptIn", { place: deskPlace }))
    })
    const pin = await step("owner sees the PIN and the clear photo", owner, async () => {
      await owner.goto("/workspace/claims/" + trueClaim)
      await shows(owner, say("claiming.heroApproved"), say("claiming.clearPhoto"))
      const seen = await photoOf(owner, foundId)
      assert(seen?.status === 200 && seen.color > 20, `The owner did not get the clear photo: ${JSON.stringify(seen)}`)
      const [code] = (await textOf(owner)).match(/^\s*\d{3}\s?\d{3}\s*$/m) ?? []
      assert(code, "The owner has no PIN")
      return code.replace(/\s/g, "")
    })

    await step("a wrong PIN is refused", custodian, async () => {
      await custodian.goto(`/workspace/review/${trueClaim}/handover`)
      await custodian.type("main input[name=pin]", pin === "000000" ? "000001" : "000000")
      await custodian.click("text=" + say("handing.confirm"))
      await custodian.click("text=" + say("claims.completeHandover"))
      await shows(custodian, say("handing.wrongTitle"))
    })
    await step("the right PIN completes the handover", custodian, async () => {
      await custodian.type("main input[name=pin]", pin)
      await custodian.click("text=" + say("handing.confirm"))
      await custodian.click("text=" + say("claims.completeHandover"))
      await shows(custodian, say("reviewing.returnedTitle", { name: people.owner }))
    })
    undo.length = 0
    undo.push(() => cancelReport(impostor, lostId))

    await step("owner has it back", owner, async () => {
      await owner.goto("/workspace/claims/" + trueClaim)
      await shows(owner, say("claiming.heroReturned"))
    })
    await step("the impostor's claim is not approved", impostor, async () => {
      await impostor.goto("/workspace/claims/" + falseClaim)
      await shows(impostor, say("claiming.heroRejected"))
      await hides(impostor, "The impostor", ...secretsOfStaff)
    })
    await step("the finder's report is closed", finder, async () => {
      await finder.goto("/workspace/reports/" + foundId)
      await shows(finder, say("reports.stepClosed"))
    })
    await step("the item is no longer listed", impostor, async () => {
      await impostor.goto("/workspace/search?q=" + encodeURIComponent(item))
      assert.equal(
        await impostor.run((id) => document.querySelectorAll(`main a[href*="${id}"]`).length, foundId), 0,
        "The returned item is still in the listing"
      )
    })
  } catch (error) {
    const problems = [...new Set(active?.problems ?? [])]
    const seen = await active
      ?.run(() => ({
        path: location.pathname,
        alerts: [...document.querySelectorAll("[role=alert], main [role=status]")]
          .map((element) => element.innerText.trim()).filter(Boolean),
      }))
      .catch(() => null)
    if (seen) error.message += `\nThis happened on ${seen.path}. Messages on the page: ${seen.alerts.join(" | ") || "none"}`
    if (problems.length) error.message += "\nThe page reported:\n" + problems.join("\n").slice(0, 1200)
    await active?.screenshot(join(out, "failed.png")).catch(() => {})
    throw error
  } finally {
    for (const takeBack of undo)
      await takeBack().catch((error) =>
        console.error("Could not take back a rehearsal item: " + error.message.split("\n")[0])
      )
    await browser.close()
  }
  const noisy = steps.filter(({ problems }) => problems.length)
  console.log(`\nThe whole story works: ${steps.length} steps in ${Math.round((Date.now() - started) / 1000)} s.`)
  if (noisy.length) console.log(`${noisy.length} steps reported browser errors. See above.`)
  console.log("Screenshots: " + out)
}

main().catch((error) => {
  console.error(`\nFAILED after ${steps.length} steps${steps.length ? ` (last good step: ${steps.at(-1).name})` : ""}`)
  console.error(error.message)
  console.error("Screenshots: " + out)
  process.exitCode = 1
})
