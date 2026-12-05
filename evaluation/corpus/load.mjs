// Turns a validated manifest plus prepared photos into the item shape wave7-heldout.mjs consumes.
import { readFile } from "node:fs/promises"
import path from "node:path"
import { loadManifest, readPrepared, sha256 } from "./manifest.mjs"
import { validateManifest } from "./validate.mjs"

export async function loadCorpus(manifestFile, photosDir) {
  const loaded = await loadManifest(manifestFile)
  const report = await validateManifest(loaded.manifest, {
    baseDir: loaded.baseDir,
  })
  if (report.errors.length) {
    throw new Error(
      "Corpus failed validation; run validate.mjs for details:\n- " +
        report.errors.join("\n- ")
    )
  }
  const { byKey, index } = await readPrepared(photosDir)
  const items = []
  for (const item of loaded.manifest.items) {
    const record = { id: item.item_group, split: item.split, category: item.category }
    for (const view of item.views) {
      const side = view.kind.toLowerCase()
      const key = `${item.item_group}/${view.kind.toLowerCase()}`
      let photoBytes = null
      if (view.photo !== null) {
        const entry = byKey.get(key)
        if (!entry || !entry.output || entry.source !== view.photo) {
          throw new Error(
            `No prepared photo for ${key}; run prepare-photos on this manifest`
          )
        }
        const source = await readFile(path.resolve(loaded.baseDir, view.photo))
        if (sha256(source) !== entry.source_sha256) {
          throw new Error(`Source photo changed for ${key}; re-run prepare-photos`)
        }
        photoBytes = await readFile(path.join(photosDir, entry.output))
        if (sha256(photoBytes) !== entry.sha256) {
          throw new Error(`Prepared photo changed for ${key}; re-run prepare-photos`)
        }
      }
      record[side] = {
        title: view.title,
        summary: view.summary,
        // Without a keywords column, the keyword baseline searches the Lost title.
        keywords: view.keywords ?? view.title,
        zone: view.zone,
        event_at: view.event_at,
        author_id: view.author_id,
        photoBytes,
      }
    }
    items.push(record)
  }
  const photoBacked = (record, side) => Boolean(record[side]?.photoBytes)
  const calibratable = items.filter(
    (record) =>
      record.split === "validation" &&
      photoBacked(record, "lost") &&
      photoBacked(record, "found")
  )
  const photographedFound = items.filter(
    (record) => record.split === "validation" && photoBacked(record, "found")
  )
  if (calibratable.length === 0 || photographedFound.length < 2) {
    throw new Error(
      "Validation needs at least one paired item with photos on both views and two photographed Found views; image thresholds cannot be calibrated otherwise"
    )
  }
  return {
    items,
    manifestBytes: loaded.bytes,
    meta: {
      name: loaded.manifest.name ?? null,
      manifestSha256: loaded.sha256,
      items: items.length,
      splits: Object.fromEntries(
        ["train", "validation", "test"].map((split) => [
          split,
          items.filter((item) => item.split === split).length,
        ])
      ),
      preparedPhotos: index.entries.filter((entry) => entry.output).length,
    },
  }
}
