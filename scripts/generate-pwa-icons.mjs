// One-off renderer for the PWA icons. Run: node scripts/generate-pwa-icons.mjs
import { readFile } from "node:fs/promises"
import { fileURLToPath } from "node:url"
import sharp from "sharp"

const outDir = new URL("../public/icons/", import.meta.url)
const source = await readFile(fileURLToPath(new URL("equista-mark.svg", outDir)), "utf8")

const sparkle = source.match(/<path[^>]*\/>/)[0]
const dot = source.match(/<circle[^>]*\/>/)[0]
const background = '<rect width="512" height="512" rx="112" fill="#201e24"/>'
const maskableBackground = '<rect width="512" height="512" fill="#201e24"/>'

function svg(body) {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">${body}</svg>`
}

// Maskable icons keep the mark inside the central 80% safe zone.
const maskableMark = `<g transform="translate(256 256) scale(0.66) translate(-256 -256)">${sparkle}${dot}</g>`
// The badge is a white monochrome silhouette, which Android requires for status-bar icons.
const badgeMark = '<path d="M256 96C270 210 302 242 416 256C302 270 270 302 256 416C242 302 210 270 96 256C210 242 242 210 256 96Z" fill="#ffffff"/>'

const targets = [
  { name: "icon-192.png", size: 192, body: background + sparkle + dot },
  { name: "icon-512.png", size: 512, body: background + sparkle + dot },
  { name: "icon-maskable-512.png", size: 512, body: maskableBackground + maskableMark },
  { name: "apple-touch-icon.png", size: 180, body: maskableBackground + sparkle + dot, flatten: true },
  { name: "badge-96.png", size: 96, body: badgeMark },
]

for (const target of targets) {
  let image = sharp(Buffer.from(svg(target.body))).resize(target.size, target.size).png()
  if (target.flatten) image = image.flatten({ background: "#201e24" })
  await image.toFile(fileURLToPath(new URL(target.name, outDir)))
  console.log("wrote", target.name)
}
