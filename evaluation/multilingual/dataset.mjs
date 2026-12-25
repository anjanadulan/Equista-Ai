import assert from "node:assert/strict"
import { createHash } from "node:crypto"
import { readFile } from "node:fs/promises"

export const LANGUAGES = ["en", "si", "ta", "singlish", "mixed"]
export const LANGUAGE_NAMES = {
  en: "English",
  si: "Sinhala",
  ta: "Tamil",
  singlish: "Singlish",
  mixed: "Mixed",
}
export const SPLITS = ["calibration", "heldout"]
const CALIBRATION_SHARE = 0.4

export const sha256 = (text) => createHash("sha256").update(text).digest("hex")

/**
 * Whole lookalike families go to one side, so no near-copy of a held-out item is ever used for
 * tuning. The order comes from a hash of the family name and was fixed before any score existed.
 */
export function splitFamilies(ids) {
  const order = [...ids].sort((a, b) =>
    sha256("equista-multilingual-v1:" + a) < sha256("equista-multilingual-v1:" + b) ? -1 : 1
  )
  const calibration = new Set(order.slice(0, Math.round(ids.length * CALIBRATION_SHARE)))
  return new Map(ids.map((id) => [id, calibration.has(id) ? "calibration" : "heldout"]))
}

export function reportId(key) {
  const h = sha256("equista-multilingual-v1:" + key)
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-8${h.slice(17, 20)}-${h.slice(20, 32)}`
}

export function validateDataset({ version, notice, families }) {
  assert.equal(version, 1)
  assert.match(notice, /synthetic/i)
  const split = splitFamilies(families.map(({ id }) => id))
  const ids = new Set()
  const texts = new Set()
  const check = (entry) => {
    assert.ok(!ids.has(entry.id), "Repeated id " + entry.id)
    ids.add(entry.id)
    assert.ok(entry.title && entry.summary && entry.category && entry.zone, "Incomplete " + entry.id)
    assert.ok(Number.isFinite(Date.parse(entry.at)), "Bad time " + entry.id)
    const text = entry.title + "\n" + entry.summary
    assert.ok(!texts.has(text), "Repeated text " + entry.id)
    texts.add(text)
    // Nothing that looks like a phone number, an email address or an ID.
    assert.doesNotMatch(text, /\d{6,}|@/)
  }
  for (const family of families) {
    assert.equal(family.split, split.get(family.id), "Wrong split for " + family.id)
    for (const item of family.items) {
      check(item)
      assert.ok(item.lost.length >= 2)
      item.lost.forEach(check)
    }
    family.noMatch.forEach(check)
    for (const query of [...family.items.flatMap(({ lost }) => lost), ...family.noMatch])
      assert.ok(LANGUAGES.includes(query.language))
  }
}

export async function loadDataset() {
  const raw = await readFile(new URL("dataset.json", import.meta.url), "utf8")
  const dataset = JSON.parse(raw)
  validateDataset(dataset)
  return { ...dataset, sha256: sha256(raw.replaceAll("\r\n", "\n")) }
}

/** The found listings and lost queries of one split, as flat rows. `answer` is null for no-match queries. */
export function splitReports(dataset, split) {
  assert.ok(SPLITS.includes(split))
  const families = dataset.families.filter((family) => family.split === split)
  const found = families.flatMap(({ id: family, items }) =>
    items.map((item) => ({ ...item, lost: undefined, family, key: item.id, id: reportId(item.id) }))
  )
  const lost = families.flatMap(({ id: family, items, noMatch }) => [
    ...items.flatMap((item) =>
      item.lost.map((query) => ({ ...query, family, key: query.id, id: reportId(query.id), answer: item.id }))
    ),
    ...noMatch.map((query) => ({ ...query, family, key: query.id, id: reportId(query.id), answer: null })),
  ])
  return { found, lost }
}
