// node evaluation/corpus/prepare-photos.mjs <manifest> <outDir>
// Reads originals only. Writes WebP copies with no EXIF, XMP, IPTC or ICC metadata, plus fingerprints.json.
import sharp from "sharp"
import { mkdir, readFile, writeFile } from "node:fs/promises"
import path from "node:path"
import { pathToFileURL } from "node:url"
import { loadManifest, sha256 } from "./manifest.mjs"
import { validateManifest } from "./validate.mjs"

export const MAX_EDGE = 1024
export const WEBP_QUALITY = 90

// Strip-by-default: sharp drops metadata unless withMetadata() is called. Re-check the output anyway.
export async function encodePhoto(input) {
  const { data, info } = await sharp(input, { failOn: "error" })
    .rotate()
    .resize({
      width: MAX_EDGE,
      height: MAX_EDGE,
      fit: "inside",
      withoutEnlargement: true,
    })
    .webp({ quality: WEBP_QUALITY })
    .toBuffer({ resolveWithObject: true })
  const meta = await sharp(data).metadata()
  if (meta.exif || meta.xmp || meta.iptc || meta.icc) {
    throw new Error("Metadata survived re-encoding; refusing to write the photo")
  }
  return { data, width: info.width, height: info.height }
}

export async function preparePhotos(manifestFile, outDir) {
  const loaded = await loadManifest(manifestFile)
  const report = await validateManifest(loaded.manifest, {
    baseDir: loaded.baseDir,
  })
  if (report.errors.length) {
    throw new Error(
      "Manifest failed validation; fix these before processing photos:\n- " +
        report.errors.join("\n- ")
    )
  }
  const outRoot = path.resolve(outDir)
  await mkdir(outRoot, { recursive: true })
  const entries = []
  for (const item of loaded.manifest.items) {
    for (const view of item.views) {
      const kind = view.kind.toLowerCase()
      const base = { item_group: item.item_group, kind, source: view.photo }
      if (view.photo === null) {
        entries.push({ ...base, source_sha256: null, output: null, sha256: null })
        continue
      }
      const source = path.resolve(loaded.baseDir, view.photo)
      const output = path.join(outRoot, `${item.item_group}-${kind}.webp`)
      if (path.resolve(output) === source) {
        throw new Error("Output would overwrite an original photo")
      }
      const input = await readFile(source)
      const encoded = await encodePhoto(input)
      await writeFile(output, encoded.data)
      entries.push({
        ...base,
        source_sha256: sha256(input),
        output: path.basename(output),
        sha256: sha256(encoded.data),
        width: encoded.width,
        height: encoded.height,
        bytes: encoded.data.length,
      })
    }
  }
  const index = {
    schema: 1,
    tool: "prepare-photos",
    sharp: sharp.versions.sharp,
    format: "webp",
    maxEdge: MAX_EDGE,
    quality: WEBP_QUALITY,
    metadata: "stripped",
    entries,
  }
  await writeFile(
    path.join(outRoot, "fingerprints.json"),
    JSON.stringify(index, null, 2) + "\n"
  )
  return {
    written: entries.filter((e) => e.output).length,
    withoutPhoto: entries.filter((e) => !e.output).length,
    outDir: outRoot,
  }
}

if (
  process.argv[1] &&
  pathToFileURL(process.argv[1]).href === import.meta.url
) {
  const [manifest, outDir] = process.argv.slice(2)
  if (!manifest || !outDir) {
    console.error("Usage: node evaluation/corpus/prepare-photos.mjs <manifest> <outDir>")
    process.exit(2)
  }
  const result = await preparePhotos(manifest, outDir)
  console.log(
    `Prepared ${result.written} photo(s) into ${result.outDir}; ${result.withoutPhoto} view(s) without a photo.`
  )
}
