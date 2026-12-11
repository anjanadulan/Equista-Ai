// Renders every app icon from the brand mark in public/icons/equista-mark.svg, which matches
// the in-app .eq-brand-mark (pink tile, lavender inset, navy sparkle).
// Run: node scripts/generate-pwa-icons.mjs
import { copyFile, readFile, writeFile } from "node:fs/promises"
import { fileURLToPath } from "node:url"
import sharp from "sharp"

const outDir = new URL("../public/icons/", import.meta.url)
const appDir = new URL("../app/", import.meta.url)
const markPath = fileURLToPath(new URL("equista-mark.svg", outDir))
const mark = await readFile(markPath, "utf8")

const sparkle = mark.match(/<path transform="translate\(106 106\)[^>]*\/>/)[0]
const sparklePath = sparkle.match(/ d="([^"]+)"/)[1]

function svg(body) {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">${body}</svg>`
}

// Full-bleed square for maskable and Apple icons: the platform applies its own mask,
// so the sparkle stays inside the central safe zone.
const square =
  '<rect width="512" height="512" fill="#bfb7f3"/>' +
  '<path fill="#ff8ad8" d="M0 0H422V292A150 150 0 0 1 272 442H0Z"/>' +
  `<g transform="translate(256 256) scale(0.78) translate(-256 -256)">${sparkle}</g>`

// Android status-bar badges must be a white silhouette.
const badge = `<path transform="translate(106 106) scale(1.171875)" fill="#ffffff" d="${sparklePath}"/>`

const targets = [
  { name: "icon-192.png", size: 192, source: mark },
  { name: "icon-512.png", size: 512, source: mark },
  { name: "icon-maskable-512.png", size: 512, source: svg(square) },
  { name: "apple-touch-icon.png", size: 180, source: svg(square) },
  { name: "badge-96.png", size: 96, source: svg(badge) },
]

for (const target of targets) {
  await sharp(Buffer.from(target.source))
    .resize(target.size, target.size)
    .png()
    .toFile(fileURLToPath(new URL(target.name, outDir)))
  console.log("wrote", target.name)
}

// Browser tab icons: a crisp SVG for modern browsers and a multi-size .ico fallback.
await copyFile(markPath, fileURLToPath(new URL("icon.svg", appDir)))
console.log("wrote app/icon.svg")

const sizes = [16, 32, 48]
const pngs = await Promise.all(
  sizes.map((size) => sharp(Buffer.from(mark)).resize(size, size).png().toBuffer())
)
const header = Buffer.alloc(6)
header.writeUInt16LE(0, 0)
header.writeUInt16LE(1, 2)
header.writeUInt16LE(sizes.length, 4)
let offset = 6 + 16 * sizes.length
const entries = sizes.map((size, index) => {
  const entry = Buffer.alloc(16)
  entry.writeUInt8(size, 0)
  entry.writeUInt8(size, 1)
  entry.writeUInt16LE(1, 4)
  entry.writeUInt16LE(32, 6)
  entry.writeUInt32LE(pngs[index].length, 8)
  entry.writeUInt32LE(offset, 12)
  offset += pngs[index].length
  return entry
})
await writeFile(
  fileURLToPath(new URL("favicon.ico", appDir)),
  Buffer.concat([header, ...entries, ...pngs])
)
console.log("wrote app/favicon.ico")
