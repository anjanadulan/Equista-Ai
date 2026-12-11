// All inputs are generated solid-colour images and synthetic text. No keys, no network, no .env files.
import test from "node:test"
import assert from "node:assert/strict"
import { createHash } from "node:crypto"
import { spawnSync } from "node:child_process"
import { copyFile, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises"
import os from "node:os"
import path from "node:path"
import { fileURLToPath } from "node:url"
import sharp from "sharp"
import { JINA_EMBEDDING_VERSION } from "../lib/matching/model.ts"
import { matchingEmbeddingInput } from "../lib/matching/text.ts"
import { loadManifest, manifestFromCsv } from "../evaluation/corpus/manifest.mjs"
import { validateManifest } from "../evaluation/corpus/validate.mjs"
import { preparePhotos } from "../evaluation/corpus/prepare-photos.mjs"
import { captureVectors } from "../evaluation/corpus/capture-jina.mjs"
import { loadCorpus } from "../evaluation/corpus/load.mjs"
import {
  parseCorpusArgs,
  runHeldout,
} from "../evaluation/wave7-heldout.mjs"

const root = fileURLToPath(new URL("../", import.meta.url))
const validator = path.join(root, "evaluation/corpus/validate.mjs")
const sha = (data) => createHash("sha256").update(data).digest("hex")

const COLOURS = [
  ["navy", [31, 58, 95]],
  ["green", [60, 122, 75]],
  ["red", [155, 44, 44]],
  ["silver", [184, 190, 198]],
  ["black", [32, 34, 37]],
  ["yellow", [217, 185, 60]],
  ["white", [238, 238, 234]],
  ["purple", [107, 63, 138]],
  ["orange", [217, 116, 43]],
  ["teal", [47, 127, 122]],
  ["pink", [214, 143, 166]],
  ["brown", [109, 76, 47]],
  ["grey", [125, 130, 134]],
  ["gold", [184, 145, 58]],
  ["beige", [216, 199, 164]],
]
const ZONES = ["library", "atrium", "canteen", "lab", "garden"]
const LAYOUT = [
  { key: "p1", paired: true, lookalike: null, formats: ["jpeg", "png"] },
  { key: "p2", paired: true, lookalike: null, formats: ["webp", "png"] },
  { key: "q1", paired: false, lookalike: null, formats: ["jpeg"] },
  { key: "l1", paired: false, lookalike: "p1", formats: ["webp"], found: true },
  { key: "l2", paired: false, lookalike: "p2", formats: ["png"], found: true },
]
const SPLITS = ["train", "validation", "test"]

// Deterministic unit vectors standing in for Jina output. The test never contacts the provider.
const vectorFor = (input) => {
  const seed = createHash("sha256").update(JSON.stringify(input)).digest()
  const raw = Array.from({ length: 512 }, (_, i) => seed[i % seed.length] / 255 - 0.5 + (i + 1) / 1000)
  const norm = Math.hypot(...raw)
  return raw.map((v) => v / norm)
}

async function writePhoto(file, [r, g, b], format, extra = {}) {
  let image = sharp({
    create: { width: 96, height: 64, channels: 3, background: { r, g, b } },
  })
  if (extra.exif) image = image.withExif({ IFD0: { Copyright: extra.exif } })
  const data =
    format === "jpeg"
      ? await image.jpeg().toBuffer()
      : format === "png"
        ? await image.png().toBuffer()
        : await image.webp({ lossless: true }).toBuffer()
  await writeFile(file, data)
}

// Builds 15 physical items (5 per split) with real image files and a manifest.
async function buildCorpus(dir, mutate = () => {}) {
  await mkdir(path.join(dir, "photos"), { recursive: true })
  const items = []
  let colour = 0
  for (const split of SPLITS) {
    for (const layout of LAYOUT) {
      const group = `${split}-${layout.key}`
      const [name, rgb] = COLOURS[colour % COLOURS.length]
      colour++
      const zone = ZONES[colour % ZONES.length]
      const views = []
      const kinds = layout.paired ? ["Lost", "Found"] : layout.found ? ["Found"] : ["Lost"]
      for (const kind of kinds) {
        const lower = kind.toLowerCase()
        const format = layout.formats[kinds.indexOf(kind) % layout.formats.length]
        const photo = `photos/${group}-${lower}.${format === "jpeg" ? "jpg" : format}`
        const shade = kind === "Found" ? rgb.map((c) => (c + 40) % 256) : rgb
        await writePhoto(path.join(dir, photo), shade, format)
        views.push({
          kind,
          title:
            kind === "Lost"
              ? `${name[0].toUpperCase() + name.slice(1)} bottle`
              : `${name[0].toUpperCase() + name.slice(1)} flask`,
          summary:
            kind === "Lost"
              ? `${name} bottle left near the ${zone} entrance.`
              : `${name} steel flask with a worn label found by the ${zone} desk.`,
          zone,
          event_at:
            kind === "Lost"
              ? `2026-11-${String(colour).padStart(2, "0")}T10:00:00+05:30`
              : `2026-11-${String(colour).padStart(2, "0")}T14:00:00+05:30`,
          author_id: `${lower}-${group}`,
          photo,
        })
      }
      items.push({
        item_group: group,
        split,
        category: "bottles",
        lookalike_of: layout.lookalike ? `${split}-${layout.lookalike}` : null,
        consent_recorded: true,
        privacy_checked: true,
        views,
      })
    }
  }
  const manifest = { version: 1, name: "generated-test-corpus", items }
  mutate(manifest)
  const manifestPath = path.join(dir, "manifest.json")
  await writeFile(manifestPath, JSON.stringify(manifest, null, 2))
  return { manifest, manifestPath, photosDir: path.join(dir, "prepared") }
}

async function workspace(t) {
  const dir = await mkdtemp(path.join(os.tmpdir(), "equista-corpus-"))
  t.after(() => rm(dir, { recursive: true, force: true }))
  return dir
}

async function writeManifest(dir, manifest) {
  const file = path.join(dir, "manifest.json")
  await writeFile(file, JSON.stringify(manifest, null, 2))
  return file
}

test("generated corpus validates and reports per-split paired, no-match and lookalike counts", async (t) => {
  const dir = await workspace(t)
  const { manifestPath } = await buildCorpus(dir)
  const loaded = await loadManifest(manifestPath)
  const report = await validateManifest(loaded.manifest, { baseDir: loaded.baseDir })
  assert.deepEqual(report.errors, [])
  assert.deepEqual(report.summary.splits.test, {
    items: 5,
    paired: 2,
    noMatch: 1,
    foundOnly: 2,
    lookalikes: 2,
    photos: 7,
  })
  assert.ok(report.warnings.some((w) => /target is at least 150/.test(w)))
})

test("validator catches cross-split leakage through lookalikes and reused photos", async (t) => {
  const dir = await workspace(t)
  const { manifestPath } = await buildCorpus(dir, (m) => {
    m.items.find((i) => i.item_group === "validation-l1").lookalike_of = "train-p1"
  })
  let loaded = await loadManifest(manifestPath)
  let report = await validateManifest(loaded.manifest, { baseDir: loaded.baseDir })
  assert.ok(report.errors.some((e) => /another split \(leakage\)/.test(e)))

  // Reusing a file from another split must be caught by content, not by file name.
  const reuse = await buildCorpus(await workspace(t))
  await copyFile(
    path.join(path.dirname(reuse.manifestPath), "photos/train-p1-lost.jpg"),
    path.join(path.dirname(reuse.manifestPath), "photos/test-q1-lost.jpg")
  )
  loaded = await loadManifest(reuse.manifestPath)
  report = await validateManifest(loaded.manifest, { baseDir: loaded.baseDir })
  assert.ok(report.errors.some((e) => /same photo bytes .*\(leakage\)/.test(e)))
})

test("missing consent is an error, and the CLI exits non-zero", async (t) => {
  const dir = await workspace(t)
  const { manifest } = await buildCorpus(dir, (m) => {
    m.items[0].consent_recorded = false
  })
  const file = await writeManifest(dir, manifest)
  const loaded = await loadManifest(file)
  const report = await validateManifest(loaded.manifest, { baseDir: loaded.baseDir })
  assert.ok(report.errors.some((e) => /consent_recorded must be true/.test(e)))
  const run = spawnSync(process.execPath, [validator, file], { cwd: root, encoding: "utf8" })
  assert.equal(run.status, 1)
  assert.match(run.stdout, /RESULT: failed/)
})

test("same-author pairs are warnings, and fail only under --strict", async (t) => {
  const dir = await workspace(t)
  const { manifest } = await buildCorpus(dir, (m) => {
    const item = m.items.find((i) => i.item_group === "train-p1")
    item.views[1].author_id = item.views[0].author_id
  })
  const file = await writeManifest(dir, manifest)
  const loaded = await loadManifest(file)
  const report = await validateManifest(loaded.manifest, { baseDir: loaded.baseDir })
  assert.deepEqual(report.errors, [])
  assert.ok(
    report.warnings.some((w) => /same author wrote Lost and Found/.test(w)),
    "same-author pair must be reported"
  )
  assert.equal(spawnSync(process.execPath, [validator, file], { cwd: root }).status, 0)
  assert.equal(
    spawnSync(process.execPath, [validator, file, "--strict"], { cwd: root }).status,
    1
  )
})

test("the CSV sheet and the JSON example normalise to the same items and both validate", async () => {
  const example = await loadManifest(path.join(root, "evaluation/corpus/manifest.example.json"))
  const sheet = await loadManifest(path.join(root, "evaluation/corpus/collection-sheet.csv"))
  assert.equal(JSON.stringify(sheet.manifest.items), JSON.stringify(example.manifest.items))
  for (const loaded of [example, sheet]) {
    const report = await validateManifest(loaded.manifest, { baseDir: loaded.baseDir })
    assert.deepEqual(report.errors, [])
    assert.equal(report.summary.splits.train.lookalikes, 2)
  }
})

test("CSV parsing rejects unknown columns and inconsistent item rows", () => {
  const header =
    "item_group,split,category,lookalike_of,consent_recorded,privacy_checked,kind,title,summary,keywords,zone,event_at,author_id,photo"
  assert.throws(() => manifestFromCsv(header.replace("photo", "image") + "\n", "x.csv"), /unknown: image/)
  const rows = [
    "g1,train,bottles,,true,true,Lost,A,\"b, c\",,library,2026-11-03T10:15:00+05:30,lost-x1,",
    "g1,test,bottles,,true,true,Found,A,b,,library,2026-11-03T10:15:00+05:30,found-x1,",
  ].join("\n")
  assert.throws(() => manifestFromCsv(`${header}\n${rows}\n`, "x.csv"), /different item-level values/)
})

test("prepare-photos strips EXIF, keeps originals untouched, bounds the edge and is deterministic", async (t) => {
  const dir = await workspace(t)
  const { manifestPath, photosDir, manifest } = await buildCorpus(dir)
  const marker = "EQUISTA-PRIVATE-MARKER-7f3a9c"
  const lostPath = path.join(dir, "photos/train-p1-lost.jpg")
  await writePhoto(lostPath, [200, 60, 60], "jpeg", { exif: marker })
  await sharp({ create: { width: 2000, height: 1200, channels: 3, background: { r: 10, g: 90, b: 40 } } })
    .png()
    .toFile(path.join(dir, "photos/train-p1-found.png"))
  assert.ok((await sharp(await readFile(lostPath)).metadata()).exif, "fixture must carry EXIF")
  const originalSha = sha(await readFile(lostPath))

  await preparePhotos(manifestPath, photosDir)
  const again = path.join(dir, "prepared-again")
  await preparePhotos(manifestPath, again)

  const index = JSON.parse(await readFile(path.join(photosDir, "fingerprints.json"), "utf8"))
  const entry = index.entries.find((e) => e.item_group === "train-p1" && e.kind === "lost")
  const prepared = await readFile(path.join(photosDir, entry.output))
  const meta = await sharp(Buffer.from(prepared)).metadata()
  assert.equal(meta.exif, undefined, "EXIF must be stripped")
  assert.equal(meta.xmp, undefined)
  assert.equal(meta.iptc, undefined)
  assert.equal(prepared.includes(marker), false, "marker bytes must be gone")
  assert.equal(sha(await readFile(lostPath)), originalSha, "original must be untouched")
  const big = index.entries.find((e) => e.item_group === "train-p1" && e.kind === "found")
  const bigMeta = await sharp(await readFile(path.join(photosDir, big.output))).metadata()
  assert.equal(bigMeta.width, 1024, "longest edge is bounded to 1024")
  assert.equal(bigMeta.format, "webp")
  assert.equal(index.entries.length, manifest.items.reduce((n, i) => n + i.views.length, 0))

  const second = JSON.parse(await readFile(path.join(again, "fingerprints.json"), "utf8"))
  assert.deepEqual(
    second.entries.map((e) => e.sha256),
    index.entries.map((e) => e.sha256),
    "same input must produce identical WebP bytes"
  )
})

test("capture-jina --dry-run makes no network calls and needs no key", async (t) => {
  const dir = await workspace(t)
  const { manifestPath, photosDir } = await buildCorpus(dir)
  await preparePhotos(manifestPath, photosDir)
  const realFetch = globalThis.fetch
  let networkCalls = 0
  globalThis.fetch = async () => {
    networkCalls++
    throw new Error("network disabled in test")
  }
  let result
  try {
    result = await captureVectors(manifestPath, {
      photosDir,
      dryRun: true,
      env: {},
      log: () => {},
    })
  } finally {
    globalThis.fetch = realFetch
  }
  assert.equal(networkCalls, 0)
  assert.equal(result.dryRun, true)
  assert.equal(result.imageInputs, 21)
  assert.equal(result.textInputs, 21)
  assert.equal(result.requests, Math.ceil(21 / 16) + Math.ceil(21 / 4))
})

test("capture-jina maps batched results by index, retries 429, and writes the harness cache format", async (t) => {
  const dir = await workspace(t)
  const { manifestPath, photosDir } = await buildCorpus(dir)
  await preparePhotos(manifestPath, photosDir)
  const calls = []
  const sleeps = []
  const fetchImpl = async (url, init) => {
    calls.push({ url, init })
    if (calls.length === 1) {
      return new Response("slow down", { status: 429, headers: { "retry-after": "0" } })
    }
    const body = JSON.parse(init.body)
    // Reverse the order so that only the index field can map each vector correctly.
    const data = body.input
      .map((input, index) => ({ index, embedding: vectorFor(input) }))
      .reverse()
    return Response.json({ model: "jina-embeddings-v5-omni-nano", data })
  }
  const out = path.join(dir, "vectors.json")
  const result = await captureVectors(manifestPath, {
    photosDir,
    out,
    env: { JINA_API_KEY: "test-key-not-real" },
    fetchImpl,
    sleep: async (ms) => sleeps.push(ms),
    log: () => {},
  })
  assert.deepEqual(sleeps, [0], "429 must back off using Retry-After")
  assert.equal(calls.length, 1 + Math.ceil(21 / 16) + Math.ceil(21 / 4))
  assert.ok(calls.every((c) => c.init.headers.Authorization === "Bearer test-key-not-real"))
  assert.equal(calls[1].init.redirect, "error")
  const imageCalls = calls.filter((c) => JSON.parse(c.init.body).input[0].image)
  assert.ok(imageCalls.length > 0)
  assert.equal(
    Buffer.from(JSON.parse(imageCalls[0].init.body).input[0].image, "base64").subarray(0, 4).toString("latin1"),
    "RIFF",
    "photos are sent as base64 WebP bytes"
  )

  const cache = JSON.parse(await readFile(out, "utf8"))
  assert.equal(cache.model, JINA_EMBEDDING_VERSION)
  assert.equal(cache.task, "text-matching")
  assert.equal(result.vectors, 42)
  assert.equal(await readFile(out, "utf8").then((t) => t.includes("test-key-not-real")), false)
  const { manifest } = await loadManifest(manifestPath)
  const firstText = matchingEmbeddingInput(manifest.items[0].views[0].title, manifest.items[0].views[0].summary)
  assert.deepEqual(cache.vectors["text:" + sha(firstText)], vectorFor({ text: firstText }))
  for (const [key, value] of Object.entries(cache.vectors)) {
    assert.ok(key.startsWith("text:") || key.startsWith("image:"))
    assert.equal(value.length, 512)
  }
})

test("a captured cache replays through the corpus harness and records its provenance", async (t) => {
  const dir = await workspace(t)
  const { manifestPath, photosDir } = await buildCorpus(dir)
  await preparePhotos(manifestPath, photosDir)
  const fetchImpl = async (url, init) => {
    const body = JSON.parse(init.body)
    return Response.json({
      model: "jina-embeddings-v5-omni-nano",
      data: body.input.map((input, index) => ({ index, embedding: vectorFor(input) })),
    })
  }
  const out = path.join(dir, "vectors.json")
  await captureVectors(manifestPath, {
    photosDir,
    out,
    env: { JINA_API_KEY: "test-key-not-real" },
    fetchImpl,
    sleep: async () => {},
    log: () => {},
  })
  const cache = JSON.parse(await readFile(out, "utf8"))
  const corpus = await loadCorpus(manifestPath, photosDir)
  const result = await runHeldout(cache, { corpus })
  assert.equal(result.model, JINA_EMBEDDING_VERSION)
  assert.match(result.encoder, /supplied-offline-cache/)
  assert.equal(result.mode, "corpus")
  assert.equal(result.results.combined.paired, 2)
  assert.equal(result.providerOutageKeywordChecks, 3)
})

test("corpus harness runs end to end, freezes calibration before test, and refuses a changed freeze", async (t) => {
  const dir = await workspace(t)
  const { manifestPath, photosDir } = await buildCorpus(dir)
  await preparePhotos(manifestPath, photosDir)
  const corpus = await loadCorpus(manifestPath, photosDir)
  assert.equal(corpus.meta.items, 15)

  const calibration = await runHeldout(undefined, { validationOnly: true, corpus })
  const frozen = JSON.parse(JSON.stringify(calibration))
  const result = await runHeldout(undefined, { corpus, frozen })
  assert.equal(result.mode, "corpus")
  assert.equal(result.sampleSha256, corpus.meta.manifestSha256)
  assert.equal(result.results.keyword.paired, 2)
  assert.equal(result.results.keyword.noMatch, 1)
  assert.equal(result.providerOutageKeywordChecks, 3)
  assert.equal(result.strongMatchThreshold, calibration.strong.cutoff)
  assert.deepEqual(result.weights, calibration.weights)
  assert.equal(result.cutoffs.combined, calibration.cutoff)

  const tampered = { ...frozen, cutoff: frozen.cutoff + 0.001 }
  await assert.rejects(
    runHeldout(undefined, { corpus, frozen: tampered }),
    /differs from the frozen file/
  )
})

test("corpus CLI argument parsing requires both paths and rejects unknown flags", () => {
  assert.throws(() => parseCorpusArgs(["--corpus", "m.json"]), /Usage/)
  assert.throws(() => parseCorpusArgs(["--corpus", "m.json", "--photos", "p", "--surprise", "x"]), /Usage/)
  assert.deepEqual(parseCorpusArgs(["--corpus", "m.json", "--photos", "p", "--calibrate"]), {
    calibrate: true,
    corpus: "m.json",
    photos: "p",
  })
})
