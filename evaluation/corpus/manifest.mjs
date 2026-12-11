// Shared corpus format. JSON manifests and the CSV collection sheet both normalise to the same shape.
import { createHash } from "node:crypto"
import { readFile } from "node:fs/promises"
import path from "node:path"

// Must match db/admin.mjs taxonomy seed (categories and zones).
export const SEEDED_CATEGORIES = [
  "bottles",
  "electronics",
  "umbrellas",
  "bags",
  "stationery",
]
export const SEEDED_ZONES = ["library", "atrium", "canteen", "lab", "garden"]
export const SPLITS = ["train", "validation", "test"]
export const KINDS = ["Lost", "Found"]
export const CSV_COLUMNS = [
  "item_group",
  "split",
  "category",
  "lookalike_of",
  "consent_recorded",
  "privacy_checked",
  "kind",
  "title",
  "summary",
  "keywords",
  "zone",
  "event_at",
  "author_id",
  "photo",
]

export const sha256 = (data) => createHash("sha256").update(data).digest("hex")

// RFC 4180 subset: quoted fields, doubled quotes, CRLF or LF line endings, optional BOM.
export function parseCsv(input) {
  const text = input.replace(/^﻿/, "")
  const rows = []
  let row = []
  let field = ""
  let quoted = false
  for (let i = 0; i < text.length; i++) {
    const c = text[i]
    if (quoted) {
      if (c === '"') {
        if (text[i + 1] === '"') {
          field += '"'
          i++
        } else quoted = false
      } else field += c
    } else if (c === '"') quoted = true
    else if (c === ",") {
      row.push(field)
      field = ""
    } else if (c === "\r") {
      // Ignored outside quotes; \n ends the row.
    } else if (c === "\n") {
      row.push(field)
      rows.push(row)
      row = []
      field = ""
    } else field += c
  }
  if (quoted) throw new Error("CSV ends inside a quoted field")
  if (field !== "" || row.length) {
    row.push(field)
    rows.push(row)
  }
  return rows.filter((cells) => !(cells.length === 1 && cells[0] === ""))
}

const csvBool = (value) =>
  value === "true" ? true : value === "false" ? false : value
const csvText = (value) => (value === "" ? undefined : value)

// One CSV row per view. Item-level columns must agree across the rows of one item_group.
export function manifestFromCsv(text, name) {
  const [header, ...rows] = parseCsv(text)
  if (!header) throw new Error("CSV sheet is empty")
  const missing = CSV_COLUMNS.filter((column) => !header.includes(column))
  const unknown = header.filter((column) => !CSV_COLUMNS.includes(column))
  if (missing.length || unknown.length) {
    throw new Error(
      "CSV columns must be exactly the template columns" +
        (missing.length ? `; missing: ${missing.join(", ")}` : "") +
        (unknown.length ? `; unknown: ${unknown.join(", ")}` : "")
    )
  }
  const column = Object.fromEntries(header.map((name, i) => [name, i]))
  const groups = new Map()
  rows.forEach((cells, index) => {
    const line = index + 2
    if (cells.length !== header.length) {
      throw new Error(
        `CSV line ${line} has ${cells.length} cells; expected ${header.length}`
      )
    }
    const row = Object.fromEntries(
      CSV_COLUMNS.map((name) => [name, cells[column[name]]])
    )
    if (!groups.has(row.item_group)) groups.set(row.item_group, [])
    groups.get(row.item_group).push({ row, line })
  })
  const itemFields = (row) =>
    JSON.stringify([
      row.split,
      row.category,
      row.lookalike_of,
      row.consent_recorded,
      row.privacy_checked,
    ])
  const items = [...groups].map(([group, list]) => {
    const first = list[0].row
    for (const { row, line } of list) {
      if (itemFields(row) !== itemFields(first)) {
        throw new Error(
          `CSV line ${line}: item ${group} has different item-level values on its rows`
        )
      }
    }
    return {
      item_group: group,
      split: first.split,
      category: first.category,
      lookalike_of: csvText(first.lookalike_of) ?? null,
      consent_recorded: csvBool(first.consent_recorded),
      privacy_checked: csvBool(first.privacy_checked),
      views: list.map(({ row }) => ({
        kind: row.kind,
        title: row.title,
        summary: row.summary,
        keywords: csvText(row.keywords),
        zone: row.zone,
        event_at: row.event_at,
        author_id: row.author_id,
        photo: csvText(row.photo) ?? null,
      })),
    }
  })
  return { version: 1, name, items }
}

// Reads a .json manifest or a .csv sheet. Photo paths are relative to the file's directory.
export async function loadManifest(file) {
  const bytes = await readFile(file)
  const name = path.basename(file)
  const text = bytes.toString("utf8")
  const manifest =
    path.extname(file).toLowerCase() === ".csv"
      ? manifestFromCsv(text, name)
      : JSON.parse(text.replace(/^﻿/, ""))
  return {
    manifest,
    bytes,
    sha256: sha256(bytes),
    baseDir: path.dirname(path.resolve(file)),
  }
}

// Index written by prepare-photos. Keys are `<item_group>/<kind>`.
export async function readPrepared(photosDir) {
  const index = JSON.parse(
    await readFile(path.join(photosDir, "fingerprints.json"), "utf8")
  )
  if (index.schema !== 1 || !Array.isArray(index.entries)) {
    throw new Error("fingerprints.json is not a prepare-photos index")
  }
  const byKey = new Map(
    index.entries.map((entry) => [
      `${entry.item_group}/${entry.kind}`,
      entry,
    ])
  )
  return { index, byKey }
}
