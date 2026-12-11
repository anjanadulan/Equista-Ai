// node evaluation/corpus/validate.mjs <manifest.json|collection-sheet.csv> [--strict]
import { readFile } from "node:fs/promises"
import path from "node:path"
import { pathToFileURL } from "node:url"
import { scrubbedMatchingText } from "../../lib/matching/text.ts"
import {
  KINDS,
  SEEDED_CATEGORIES,
  SEEDED_ZONES,
  SPLITS,
  loadManifest,
  sha256,
} from "./manifest.mjs"

export const TARGET_ITEMS = 150
const GROUP = /^[a-z0-9][a-z0-9-]{1,39}$/
const AUTHOR = /^[A-Za-z0-9][A-Za-z0-9_-]{1,31}$/
const EVENT =
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d{1,3})?)?(Z|[+-]\d{2}:\d{2})$/
const ITEM_KEYS = [
  "item_group",
  "split",
  "category",
  "lookalike_of",
  "consent_recorded",
  "privacy_checked",
  "views",
]
const VIEW_KEYS = [
  "kind",
  "title",
  "summary",
  "keywords",
  "zone",
  "event_at",
  "author_id",
  "photo",
]

// Magic-byte check. File extensions are not trusted.
export function imageKind(buffer) {
  if (buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8)
    return buffer[2] === 0xff ? "jpeg" : null
  if (
    buffer.length >= 8 &&
    buffer
      .subarray(0, 8)
      .equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))
  )
    return "png"
  if (
    buffer.length >= 12 &&
    buffer.subarray(0, 4).toString("latin1") === "RIFF" &&
    buffer.subarray(8, 12).toString("latin1") === "WEBP"
  )
    return "webp"
  return null
}

const plain = (value) =>
  value !== null && typeof value === "object" && !Array.isArray(value)

// Errors block use; warnings block use only with --strict.
export async function validateManifest(manifest, { baseDir = process.cwd() } = {}) {
  const errors = []
  const warnings = []
  const err = (message) => errors.push(message)
  const warn = (message) => warnings.push(message)
  const summary = { items: 0, splits: {}, cells: [], missingCategories: {} }
  const report = () => ({ errors, warnings, summary })

  if (!plain(manifest)) {
    err("manifest must be a JSON object or CSV sheet")
    return report()
  }
  if (manifest.version !== 1) err("version must be 1")
  if (!Array.isArray(manifest.items) || manifest.items.length === 0) {
    err("items must be a non-empty array")
    return report()
  }

  const byId = new Map()
  const usable = []
  for (const [index, item] of manifest.items.entries()) {
    const id =
      plain(item) && typeof item.item_group === "string"
        ? item.item_group
        : `items[${index}]`
    if (!plain(item)) {
      err(`${id}: item must be an object`)
      continue
    }
    for (const key of Object.keys(item)) {
      if (!ITEM_KEYS.includes(key)) err(`${id}: unknown field "${key}"`)
    }
    if (!GROUP.test(String(item.item_group ?? ""))) {
      err(`${id}: item_group must be 2-40 lowercase letters, digits or hyphens`)
    }
    if (!SPLITS.includes(item.split)) {
      err(`${id}: split must be one of ${SPLITS.join(", ")}`)
    }
    if (!SEEDED_CATEGORIES.includes(item.category)) {
      err(`${id}: category must be one of ${SEEDED_CATEGORIES.join(", ")}`)
    }
    if (item.consent_recorded !== true) {
      err(
        `${id}: consent_recorded must be true; drop the item if consent was not recorded`
      )
    }
    if (item.privacy_checked !== true) {
      err(
        `${id}: privacy_checked must be true after checking every photo for faces, ID documents, name tags and screens`
      )
    }
    if (
      item.lookalike_of !== undefined &&
      item.lookalike_of !== null &&
      typeof item.lookalike_of !== "string"
    ) {
      err(`${id}: lookalike_of must be null or an item_group`)
    }
    if (byId.has(item.item_group)) {
      const first = byId.get(item.item_group)
      err(
        first.split !== item.split
          ? `${id}: appears in more than one split (leakage)`
          : `${id}: duplicate item_group`
      )
      continue
    }

    const views = { Lost: null, Found: null }
    const viewList = Array.isArray(item.views) ? item.views : null
    if (!viewList || viewList.length < 1 || viewList.length > 2) {
      err(`${id}: views must contain one Lost and/or one Found view`)
    }
    const photos = []
    for (const view of viewList ?? []) {
      const label = `${id} ${view?.kind ?? "?"}`
      if (!plain(view)) {
        err(`${label}: view must be an object`)
        continue
      }
      for (const key of Object.keys(view)) {
        if (!VIEW_KEYS.includes(key)) err(`${label}: unknown field "${key}"`)
      }
      if (!KINDS.includes(view.kind)) {
        err(`${label}: kind must be Lost or Found`)
        continue
      }
      if (views[view.kind]) err(`${label}: duplicate ${view.kind} view`)
      views[view.kind] = view
      const title = typeof view.title === "string" ? view.title.trim() : ""
      const summaryText =
        typeof view.summary === "string" ? view.summary.trim() : ""
      if (title.length < 1 || title.length > 90) {
        err(`${label}: title must be 1-90 characters`)
      }
      if (summaryText.length < 1 || summaryText.length > 240) {
        err(`${label}: summary must be 1-240 characters`)
      }
      if (
        view.keywords !== undefined &&
        (typeof view.keywords !== "string" || view.keywords.length > 120)
      ) {
        err(`${label}: keywords must be at most 120 characters`)
      }
      if (title && summaryText) {
        const raw = `${title}\n${summaryText}`
          .normalize("NFKC")
          .replace(/[​-‍⁠﻿]/gu, "")
          .replace(/\s+/gu, " ")
          .trim()
        if (scrubbedMatchingText(title, summaryText) !== raw) {
          err(
            `${label}: title or summary contains a link, contact detail or ID-like number; rewrite it without personal identifiers`
          )
        }
      }
      if (!SEEDED_ZONES.includes(view.zone)) {
        err(`${label}: zone must be one of ${SEEDED_ZONES.join(", ")}`)
      }
      if (
        typeof view.event_at !== "string" ||
        !EVENT.test(view.event_at) ||
        Number.isNaN(Date.parse(view.event_at))
      ) {
        err(`${label}: event_at must be ISO 8601 with an offset, e.g. 2026-11-03T10:15:00+05:30`)
      }
      if (typeof view.author_id !== "string" || !AUTHOR.test(view.author_id)) {
        err(`${label}: author_id must be a pseudonym of 2-32 letters, digits, _ or -`)
      }
      if (!("photo" in view)) {
        err(`${label}: photo is required; use null when there is no photo`)
      } else if (view.photo !== null) {
        if (
          typeof view.photo !== "string" ||
          !view.photo.trim() ||
          path.isAbsolute(view.photo) ||
          view.photo.split(/[\\/]/).includes("..")
        ) {
          err(`${label}: photo must be a relative path inside the manifest folder`)
        } else {
          try {
            const bytes = await readFile(path.resolve(baseDir, view.photo))
            if (!imageKind(bytes)) {
              err(`${label}: photo is not a JPEG, PNG or WebP file`)
            } else {
              photos.push({ kind: view.kind, sha: sha256(bytes) })
            }
          } catch {
            err(`${label}: photo file not found: ${view.photo}`)
          }
        }
      }
    }
    if (viewList && viewList.length && !views.Lost && !views.Found) {
      err(`${id}: no valid Lost or Found view`)
    }
    if (photos.length > 0 && item.item_group) {
      const shas = new Set(photos.map((p) => p.sha))
      if (shas.size < photos.length) {
        warn(`${id}: identical photo on both views; use a different angle or lighting`)
      }
    }
    const record = {
      id,
      split: item.split,
      category: item.category,
      lookalike_of: item.lookalike_of ?? null,
      views,
      photos,
    }
    byId.set(item.item_group, record)
    usable.push(record)
  }
  summary.items = manifest.items.length

  // Lookalikes must resolve inside the same split and category.
  for (const record of usable) {
    if (record.lookalike_of === null) continue
    const target = byId.get(record.lookalike_of)
    if (record.lookalike_of === record.id) {
      err(`${record.id}: lookalike_of cannot name the item itself`)
    } else if (!target) {
      err(`${record.id}: lookalike_of "${record.lookalike_of}" does not match any item`)
    } else if (target.split !== record.split) {
      err(`${record.id}: lookalike_of points into another split (leakage)`)
    } else if (target.category !== record.category) {
      err(`${record.id}: lookalike_of must share the category`)
    }
  }

  // The same photo bytes or copied descriptions across items leak information between splits.
  const photoOwners = new Map()
  const textOwners = new Map()
  for (const record of usable) {
    for (const photo of record.photos) {
      const owners = photoOwners.get(photo.sha) ?? []
      owners.push(record.id)
      photoOwners.set(photo.sha, owners)
    }
    for (const kind of KINDS) {
      const view = record.views[kind]
      if (!view || typeof view.title !== "string") continue
      const text = `${view.title} ${view.summary}`
        .normalize("NFKC")
        .replace(/\s+/gu, " ")
        .trim()
        .toLowerCase()
      const owners = textOwners.get(text) ?? []
      owners.push({ id: record.id, split: record.split })
      textOwners.set(text, owners)
    }
  }
  for (const owners of photoOwners.values()) {
    const distinct = [...new Set(owners)]
    if (distinct.length > 1) {
      err(`same photo bytes used by ${distinct.join(" and ")} (leakage)`)
    }
  }
  for (const owners of textOwners.values()) {
    const ids = [...new Set(owners.map((o) => o.id))]
    if (ids.length < 2) continue
    const splits = new Set(owners.map((o) => o.split))
    if (splits.size > 1) {
      err(`identical description used across splits by ${ids.join(" and ")} (leakage)`)
    } else {
      warn(`identical description used by ${ids.join(" and ")}`)
    }
  }

  for (const record of usable) {
    const { Lost, Found } = record.views
    if (Lost && Found && Lost.author_id === Found.author_id) {
      warn(`${record.id}: the same author wrote Lost and Found; use two different people`)
    }
    if (Lost && Found && record.photos.length < 2) {
      warn(`${record.id}: paired item has fewer than 2 photos; add a second angle or lighting`)
    }
  }

  // Split and category requirements.
  for (const split of SPLITS) {
    const inSplit = usable.filter((r) => r.split === split)
    const paired = inSplit.filter((r) => r.views.Lost && r.views.Found)
    const noMatch = inSplit.filter((r) => r.views.Lost && !r.views.Found)
    const lookalikes = inSplit.filter((r) => r.lookalike_of !== null)
    const photos = inSplit.reduce(
      (sum, r) => sum + r.photos.length,
      0
    )
    summary.splits[split] = {
      items: inSplit.length,
      paired: paired.length,
      noMatch: noMatch.length,
      foundOnly: inSplit.filter((r) => !r.views.Lost && r.views.Found).length,
      lookalikes: lookalikes.length,
      photos,
    }
    if (paired.length === 0) {
      err(`${split}: no paired items (Lost and Found views for one item)`)
    }
    if (noMatch.length === 0) {
      err(`${split}: no unpaired no-match queries (Lost-only items)`)
    }
    for (const category of SEEDED_CATEGORIES) {
      const cell = inSplit.filter((r) => r.category === category)
      const cellLookalikes = cell.filter((r) => r.lookalike_of !== null)
      if (cell.length === 0) {
        summary.missingCategories[category] ??= []
        summary.missingCategories[category].push(split)
        continue
      }
      if (cellLookalikes.length < 2) {
        err(
          `${split}/${category}: ${cellLookalikes.length} lookalike item(s); need at least 2 (set lookalike_of)`
        )
      }
      summary.cells.push({
        split,
        category,
        items: cell.length,
        paired: cell.filter((r) => r.views.Lost && r.views.Found).length,
        noMatch: cell.filter((r) => r.views.Lost && !r.views.Found).length,
        lookalikes: cellLookalikes.length,
        photos: cell.reduce((sum, r) => sum + r.photos.length, 0),
      })
    }
  }
  // Image calibration needs photo-backed pairs and other photographed found views to rank against.
  const photoPairs = usable.filter(
    (r) =>
      r.split === "validation" &&
      r.views.Lost &&
      r.views.Found &&
      r.photos.some((p) => p.kind === "Lost") &&
      r.photos.some((p) => p.kind === "Found")
  )
  const photographedFound = usable.filter(
    (r) => r.split === "validation" && r.photos.some((p) => p.kind === "Found")
  )
  if (photoPairs.length === 0 || photographedFound.length < 2) {
    warn(
      "validation needs at least one paired item with photos on both views and two photographed Found views; the held-out harness cannot calibrate image thresholds without them"
    )
  }
  for (const [category, splits] of Object.entries(summary.missingCategories)) {
    warn(`category ${category} has no items in: ${splits.join(", ")}`)
  }
  if (usable.length < TARGET_ITEMS) {
    warn(
      `${usable.length} items; the proposal target is at least ${TARGET_ITEMS} physical items`
    )
  }
  return report()
}

const pad = (text, width) => String(text).padEnd(width)

export function formatReport(report, loaded) {
  const lines = []
  if (loaded) {
    lines.push(`Manifest ${loaded.sha256} (${loaded.bytes.length} bytes)`)
  }
  lines.push("", "Split summary", "")
  const splitRows = Object.entries(report.summary.splits)
  const splitHead = ["split", "items", "paired", "no-match", "found-only", "lookalikes", "photos"]
  const splitBody = splitRows.map(([split, s]) => [
    split,
    s.items,
    s.paired,
    s.noMatch,
    s.foundOnly,
    s.lookalikes,
    s.photos,
  ])
  lines.push(...table(splitHead, splitBody))
  lines.push("", "Per category", "")
  const cellHead = ["split", "category", "items", "paired", "no-match", "lookalikes", "photos"]
  lines.push(
    ...table(
      cellHead,
      report.summary.cells.map((c) => [
        c.split,
        c.category,
        c.items,
        c.paired,
        c.noMatch,
        c.lookalikes,
        c.photos,
      ])
    )
  )
  lines.push("", `Errors (${report.errors.length})`)
  lines.push(...report.errors.map((e) => `  - ${e}`))
  lines.push("", `Warnings (${report.warnings.length})`)
  lines.push(...report.warnings.map((w) => `  - ${w}`))
  lines.push(
    "",
    report.errors.length ? "RESULT: failed" : "RESULT: passed (see warnings)"
  )
  return lines.join("\n")
}

function table(head, body) {
  const all = [head, ...body].map((row) => row.map(String))
  const widths = head.map((_, i) => Math.max(...all.map((row) => row[i].length)))
  const line = (row) =>
    row
      .map((cell, i) => pad(cell, widths[i]))
      .join("  ")
      .trimEnd()
  return [line(head), widths.map((w) => "-".repeat(w)).join("  "), ...body.map((row) => line(row.map(String)))]
}

if (
  process.argv[1] &&
  pathToFileURL(process.argv[1]).href === import.meta.url
) {
  const args = process.argv.slice(2)
  const file = args.find((arg) => !arg.startsWith("--"))
  const strict = args.includes("--strict")
  if (!file || args.some((arg) => arg.startsWith("--") && arg !== "--strict")) {
    console.error("Usage: node evaluation/corpus/validate.mjs <manifest.json|collection-sheet.csv> [--strict]")
    process.exit(2)
  }
  const loaded = await loadManifest(file)
  const result = await validateManifest(loaded.manifest, {
    baseDir: loaded.baseDir,
  })
  console.log(formatReport(result, loaded))
  process.exitCode =
    result.errors.length || (strict && result.warnings.length) ? 1 : 0
}
