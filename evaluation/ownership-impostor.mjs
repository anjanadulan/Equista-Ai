// A simulation, not a study. It asks how the ownership bands behave when invented people with
// stated knowledge answer invented items, before and after hiding the photo. Every rate it
// prints follows from ASSUMPTIONS below and from the guess chances in lib/ownership/score.ts.
//
//   node evaluation/ownership-impostor.mjs                    2,000 people per row, seed 2026
//   node evaluation/ownership-impostor.mjs --people 500 --seed 7 --json
//   node evaluation/ownership-impostor.mjs --csv answers.csv  score real answers instead
//
// docs/ownership-proof.md describes the CSV columns. Nothing here opens a network connection
// or a database.
import { readFileSync } from "node:fs"
import { parseArgs } from "node:util"

import { revealsAnswer } from "../lib/ownership/compare.ts"
import { provesInstantly } from "../lib/ownership/instant.ts"
import { assessOwnership, BAND_LIMITS, EVIDENCE_MODEL } from "../lib/ownership/score.ts"

const BANDS = ["strong", "mixed", "weak", "none"]

export const ASSUMPTIONS = {
  detailsPerItem: 3,
  /** Share of hidden details that somebody could read off the clear photo. */
  visibleInPhoto: 0.6,
  /** Someone looking at the clear photo reads a visible detail correctly this often. */
  photoReading: 0.95,
  /** Someone who held or saw the item for a moment remembers each detail this often. */
  insiderKnows: 0.35,
  /** An impostor who does not know guesses this often and otherwise admits doubt. */
  impostorGuesses: 0.7,
  /** An owner who does not remember a detail is honest about it this often. */
  ownerAdmits: 0.6,
  /** Owners who had already written a given detail in their own earlier lost report. */
  ownerWroteBefore: 0.25,
  remembers: { typical: 0.9, forgetful: 0.6 },
}

// Values with their relative frequency, and how a Sinhala, Tamil or Singlish writer says them.
// The last two marks are deliberately absent from lib/language/vocabulary.ts.
const COLORS = [
  ["black", 25, "කළු පාට", "கருப்பு", "kalu"], ["blue", 18, "නිල්", "நீலம்", "nil pata"],
  ["red", 12, "රතු පාටයි", "சிவப்பு", "rathu"], ["gray", 10, "අළු", "சாம்பல்", "alu pata"],
  ["brown", 10, "දුඹුරු", "பழுப்பு", "dumburu"], ["white", 8, "සුදු", "வெள்ளை", "sudu"],
  ["green", 7, "කොළ පාට", "பச்சை", "kola pata"], ["pink", 5, "රෝස", "இளஞ்சிவப்பு", "rosa"],
  ["yellow", 3, "කහ", "மஞ்சள்", "kaha"], ["purple", 2, "දම් පාට", "ஊதா", "dam pata"],
]
const NUMBERS = [
  ["2", 25, "දෙකයි", "இரண்டு", "dekak"], ["3", 25, "තුනයි", "மூன்று", "thunak"],
  ["1", 15, "එකක්", "ஒன்று", "ekak"], ["4", 15, "හතරයි", "நான்கு", "hatharak"],
  ["5", 10, "පහක්", "ஐந்து", "pahak"], ["6", 5, "හයක්", "ஆறு", "hayak"],
  ["7", 3, "හතක්", "ஏழு", "hathak"], ["8", 2, "අටක්", "எட்டு", "atak"],
]
const MARKS = [
  ["scratch", 20, "සීරීම්", "கீறல்", "seerila"], ["sticker", 18, "ස්ටිකර් එකක්", "ஸ்டிக்கர்", "istikar"],
  ["crack", 12, "පැළුණු", "விரிசல்", "palunu"], ["stain", 12, "පැල්ලම්", "கறை", "pallam"],
  ["initials", 10, "මුලකුරු", "முதலெழுத்து", "initials"], ["dent", 8, "තැළුණු", "நசுங்கிய", "thalila"],
  ["torn", 6, "ඉරුණු", "கிழிந்த", "irila"], ["star", 8, "තරුවක්", "நட்சத்திரம்", "tharuwak"],
  ["dragon", 6, "මකරෙක්", "டிராகன்", "makarek"],
]
const CHOICES = [
  ["Bus pass", "Gym card", "Bank card", "Shop loyalty card"],
  ["Bata", "Nike", "Adidas", "No brand name"],
  ["Coins", "A receipt", "A key", "Nothing"],
]
const PLACES = ["lining", "zip", "inner pocket", "strap", "base"]
const LANGUAGE = { si: 2, ta: 3, singlish: 4 }

/** Mulberry32: small, seedable and the same on every machine. */
function random(seed) {
  let state = seed >>> 0
  return () => {
    state = (state + 0x6d2b79f5) >>> 0
    let mixed = Math.imul(state ^ (state >>> 15), state | 1)
    mixed ^= mixed + Math.imul(mixed ^ (mixed >>> 7), mixed | 61)
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 2 ** 32
  }
}

const pick = (list, next) => list[Math.floor(next() * list.length)]
function weighted(list, next) {
  let point = next() * list.reduce((sum, entry) => sum + entry[1], 0)
  return list.find((entry) => (point -= entry[1]) < 0) ?? list.at(-1)
}

function makeItem(next) {
  const outer = weighted(COLORS, next)[0]
  const publicTexts = [`${outer} wallet\nFound near the stairs this morning\nWallets\nCanteen`]
  const kinds = ["color", "number", "text", "choice"]
    .map((kind) => [next(), kind])
    .sort(([a], [b]) => a - b)
    .slice(0, ASSUMPTIONS.detailsPerItem)
  const details = kinds.map(([, kind], index) => {
    for (;;) {
      const place = pick(PLACES, next)
      const base = { id: String(index), kind, options: [], source: "finder" }
      let source = null
      let detail
      if (kind === "choice") {
        const options = pick(CHOICES, next)
        detail = { ...base, question: "Which of these fits what is inside?", options, answers: [pick(options, next)] }
      } else {
        source = { color: COLORS, number: NUMBERS, text: MARKS }[kind]
        const entry = weighted(source, next)
        const question = {
          color: `What colour is the ${place}?`,
          number: "How many cards are inside?",
          text: `What mark is on the ${place}?`,
        }[kind]
        detail = { ...base, question, answers: [entry[0]], entry }
      }
      // The app refuses a detail that the listing already shows, so the finder picks another.
      if (!revealsAnswer(detail, publicTexts))
        return { ...detail, values: source, visible: next() < ASSUMPTIONS.visibleInPhoto }
    }
  })
  return { outer, details, publicTexts }
}

function guess(detail, next) {
  if (next() >= ASSUMPTIONS.impostorGuesses) return null
  return detail.values ? weighted(detail.values, next)[0] : pick(detail.options, next)
}

function misspell(word, next) {
  if (word.length < 5) return word
  const at = 1 + Math.floor(next() * (word.length - 2))
  return next() < 0.5
    ? word.slice(0, at) + word.slice(at + 1)
    : word.slice(0, at) + word[at + 1] + word[at] + word.slice(at + 2)
}

const owner = ({ memory = "typical", typos = false, language = null } = {}) => (item, detail, next) => {
  if (next() >= ASSUMPTIONS.remembers[memory])
    return next() < ASSUMPTIONS.ownerAdmits
      ? null
      : detail.values ? weighted(detail.values, next)[0] : pick(detail.options, next)
  if (detail.kind === "choice") return detail.answers[0]
  if (language) return detail.entry[LANGUAGE[language]]
  return typos ? misspell(detail.answers[0], next) : detail.answers[0]
}

function prepared(item, detail, { text, number, hedge }) {
  if (detail.kind === "text") return text
  if (detail.kind === "number") return number
  if (detail.kind === "choice") return null
  const colors = ["black", "blue", "red"].filter((color) => color !== item.outer)
  return hedge ? colors.slice(0, 2).join(" or ") : colors[0]
}

const strangers = {
  /** Has not opened the listing. */
  "blind guesser": (item, detail, next) => guess(detail, next),
  /** Repeats the listing where it fits the question, and guesses the rest. */
  "listing reader": (item, detail, next) =>
    detail.kind === "color" && next() < 0.5 ? item.outer : guess(detail, next),
  /** Writes the six most common answers instead of one, hoping that one of them hits. */
  "list writer": (item, detail, next) =>
    detail.values
      ? [...detail.values].sort((a, b) => b[1] - a[1]).slice(0, 6).map(([value]) => value).join(" ")
      : guess(detail, next),
  /** The reviewer's trick: four common marks in one natural sentence, and two of everything else. */
  "tuned sentence writer": (item, detail) =>
    prepared(item, detail, { text: "there is a scratch with a sticker by the crack initials", number: "2 or 3", hedge: true }),
  /**
   * Knows the lists above and prepared fixed answers for them. Among the best found when every
   * group of up to four marks was tried against the current rules. An invented word such as
   * "dragon" costs nothing when it is wrong.
   */
  "best prepared answers": (item, detail) =>
    prepared(item, detail, { text: "there is a star by the dragon", number: "2", hedge: false }),
  /** One guess per question, always the most common one. An instant approval forgives no second guess. */
  "most common answers": (item, detail, next) =>
    prepared(item, detail, { text: "scratch", number: "2", hedge: false }) ?? pick(detail.options, next),
  /** Matched through a fake report. Only the old flow shows this person a clear photo. */
  "matched photo viewer": (item, detail, next, flow) =>
    flow === "old" && detail.visible && next() < ASSUMPTIONS.photoReading
      ? detail.answers[0]
      : strangers["listing reader"](item, detail, next),
  /** Handled the item briefly. Neither flow can tell this knowledge from ownership. */
  "brief insider": (item, detail, next) =>
    next() < ASSUMPTIONS.insiderKnows ? detail.answers[0] : guess(detail, next),
}
const owners = {
  "owner, typical memory": owner(),
  "owner, forgetful": owner({ memory: "forgetful" }),
  "owner, typing mistakes": owner({ typos: true }),
  "owner, Sinhala": owner({ language: "si" }),
  "owner, Tamil": owner({ language: "ta" }),
  "owner, Singlish": owner({ language: "singlish" }),
}

function runGroup(respond, flow, genuine, people, seed) {
  const next = random(seed)
  const bands = Object.fromEntries(BANDS.map((band) => [band, 0]))
  let instant = 0
  for (let person = 0; person < people; person++) {
    const item = makeItem(next)
    const answers = item.details.map((detail) => ({ id: detail.id, answer: respond(item, detail, next, flow) }))
    const priorTexts = genuine
      ? item.details
          .filter(() => next() < ASSUMPTIONS.ownerWroteBefore)
          .map((detail) => `${detail.question.replace(/[?]/g, "")} ${detail.answers[0]}`)
      : []
    const assessment = assessOwnership({
      details: item.details, answers, publicTexts: item.publicTexts, priorTexts,
      insider: false, attempt: 1, statement: "",
    })
    bands[assessment.band]++
    if (provesInstantly(assessment)) instant++
  }
  return { ...Object.fromEntries(BANDS.map((band) => [band, bands[band] / people])), instant: instant / people }
}

export function simulate({ people = 2000, seed = 2026 } = {}) {
  const rows = []
  for (const [genuine, group] of [[false, strangers], [true, owners]])
    for (const [name, respond] of Object.entries(group))
      for (const flow of ["old", "new"])
        // The same seed for both flows: the same items and the same people, before and after.
        rows.push({ who: name, genuine, flow, ...runGroup(respond, flow, genuine, people, seed) })
  return rows
}

/** Minimal CSV: quoted fields, doubled quotes and either line ending. */
export function parseCsv(text) {
  const rows = [[""]]
  let quoted = false
  for (let index = 0; index < text.length; index++) {
    const mark = text[index]
    if (quoted) {
      if (mark !== '"') rows.at(-1)[rows.at(-1).length - 1] += mark
      else if (text[index + 1] === '"') rows.at(-1)[rows.at(-1).length - 1] += text[++index]
      else quoted = false
    } else if (mark === '"') quoted = true
    else if (mark === ",") rows.at(-1).push("")
    else if (mark === "\n") rows.push([""])
    else if (mark !== "\r" && mark !== "\uFEFF") rows.at(-1)[rows.at(-1).length - 1] += mark
  }
  const [header, ...body] = rows.filter((row) => row.some((field) => field.trim()))
  return body.map((row) => Object.fromEntries(header.map((name, index) => [name.trim(), (row[index] ?? "").trim()])))
}

/** Scores answers collected from people. One CSV row is one person's answer to one question. */
export function scoreCsv(text) {
  const people = Map.groupBy(parseCsv(text), (row) => JSON.stringify([row.item, row.person]))
  const groups = new Map()
  for (const rows of people.values()) {
    const [{ item, person, group, listing, prior }] = rows
    if (!item || !person || !group) throw new Error("Every row needs item, person and group.")
    const list = (value) => (value ?? "").split("|").map((part) => part.trim()).filter(Boolean)
    const details = rows.map((row, index) => {
      if (!["choice", "color", "number", "text"].includes(row.kind) || !row.question || !row.expected)
        throw new Error(`Check kind, question and expected for ${person}, item ${item}.`)
      return { id: String(index), kind: row.kind, question: row.question, answers: list(row.expected), options: list(row.options), source: "finder" }
    })
    const { band } = assessOwnership({
      details, answers: rows.map((row, index) => ({ id: String(index), answer: row.answer || null })),
      publicTexts: list(listing), priorTexts: list(prior), insider: false, attempt: 1, statement: "",
    })
    const counts = groups.get(group) ?? { people: 0, strong: 0, mixed: 0, weak: 0, none: 0 }
    counts.people++
    counts[band]++
    groups.set(group, counts)
  }
  return [...groups].map(([group, counts]) => ({ group, ...counts }))
}

function table(rows) {
  const percent = (value) => (value * 100).toFixed(1).padStart(6) + "%"
  const lines = [["Who answers", "Flow", ...BANDS, "strong or mixed", "approved automatically"].join(" | ")]
  for (const row of rows)
    lines.push([row.who.padEnd(23), row.flow, ...BANDS.map((band) => percent(row[band])), percent(row.strong + row.mixed), percent(row.instant)].join(" | "))
  return lines.join("\n")
}

if (import.meta.main) {
  const { values } = parseArgs({
    options: {
      csv: { type: "string" }, json: { type: "boolean", default: false },
      people: { type: "string", default: "2000" }, seed: { type: "string", default: "2026" },
    },
  })
  if (values.csv) {
    const rows = scoreCsv(readFileSync(values.csv, "utf8"))
    if (values.json) console.log(JSON.stringify(rows, null, 2))
    else console.table(rows)
  } else {
    const people = Number(values.people)
    const seed = Number(values.seed)
    if (!Number.isInteger(people) || people < 1 || !Number.isInteger(seed)) throw new Error("Use whole numbers for --people and --seed.")
    const rows = simulate({ people, seed })
    if (values.json) console.log(JSON.stringify({ people, seed, ASSUMPTIONS, EVIDENCE_MODEL, BAND_LIMITS, rows }, null, 2))
    else {
      console.log(`SIMULATION with invented items and people: ${people} per row, seed ${seed}.`)
      console.log("Old flow: a matched person sees the clear photo. New flow: a grey blur.")
      console.log("Both flows are scored the same way, so only what the person could know differs.")
      console.log("Approved automatically: the answers pass the rule. The other conditions are not simulated.\n")
      console.log(table(rows))
      console.log(`\nSampling error is up to ${(196 * Math.sqrt(0.25 / people)).toFixed(1)} points. The assumptions matter far more than that.`)
    }
  }
}
