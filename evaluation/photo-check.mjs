// Measures the automatic covers (components/ui/photo-check.ts) in a real Chrome:
//   node evaluation/photo-check.mjs [--faces folder] [--items folder] [--out folder]
// Cards, labels and numbers are drawn here and invented. Face pictures are not in the repo:
// a name in --faces ends with the number of faces, like "crew-7.jpg". --items adds photos of
// ordinary things, where every cover is a mistake. --out saves each photo with its covers.
import { realpathSync } from "node:fs"
import { createServer } from "node:http"
import { mkdir, readFile, readdir } from "node:fs/promises"
import { stripTypeScriptTypes } from "node:module"
import { extname, join } from "node:path"
import { fileURLToPath } from "node:url"
import { parseArgs } from "node:util"

import sharp from "sharp"

import { openBrowser } from "../scripts/demo/browser.mjs"

const root = fileURLToPath(new URL("../", import.meta.url))
const types = { ".js": "text/javascript", ".mjs": "text/javascript", ".wasm": "application/wasm" }
const packages = {
  '"@mediapipe/tasks-vision"': '"/node_modules/@mediapipe/tasks-vision/vision_bundle.mjs"',
  '"tesseract.js"': '"/node_modules/tesseract.js/dist/tesseract.esm.min.js"',
}

/**
 * Opens the real modules in Chrome without Next.js. `problems` lists every request to another
 * site that a script tried to make: the browser reports them because of the policy below.
 */
export async function openPhotoCheck() {
  const problems = []
  const photos = new Map()
  const server = createServer(async (request, response) => {
    const { pathname } = new URL(request.url, "http://localhost")
    try {
      if (pathname === "/report") {
        for await (const part of request) problems.push(String(part))
        return response.end()
      }
      const headers = {
        "Content-Security-Policy": "connect-src 'self'; report-uri /report",
        "Content-Type": types[extname(pathname)] ?? "text/html",
      }
      if (pathname === "/") return response.writeHead(200, headers).end("<!doctype html><title>Photo check</title>")
      if (photos.has(pathname)) return response.end(photos.get(pathname))
      const base = pathname.startsWith("/photo-check/") ? join(root, "public") : root
      let path = join(base, pathname)
      if (pathname.startsWith("/components/") && !extname(path)) path += ".ts"
      let body = await readFile(path)
      if (path.endsWith(".ts")) {
        headers["Content-Type"] = "text/javascript"
        body = stripTypeScriptTypes(String(body), { mode: "strip" })
        for (const [name, file] of Object.entries(packages)) body = body.replaceAll(name, file)
      }
      response.writeHead(200, headers).end(body)
    } catch {
      response.writeHead(404).end()
    }
  }).listen(0, "localhost")
  await new Promise((resolve) => server.once("listening", resolve))
  const browser = await openBrowser()
  const page = await (await browser.session()).page()
  await page.goto(`http://localhost:${server.address().port}/`)
  let number = 0
  return {
    problems,
    page,
    async check(photo) {
      const path = "/photo/" + ++number
      photos.set(path, photo)
      return page.run(async (address) => {
        const { checkPhoto } = await import("/components/ui/photo-check.ts")
        const blob = await (await fetch(address)).blob()
        const started = performance.now()
        let slowest = 0
        let last = started
        // The longest time in which the page could not react to a tap.
        const timer = setInterval(() => {
          slowest = Math.max(slowest, performance.now() - last)
          last = performance.now()
        }, 10)
        const result = await checkPhoto(blob, new AbortController().signal)
        clearInterval(timer)
        return { ...result, ms: Math.round(performance.now() - started), stuck: Math.round(slowest) }
      }, path)
    },
    async close() {
      await browser.close()
      server.closeAllConnections()
      server.close()
    },
  }
}

const WIDTH = 1600
const HEIGHT = 1200
/** Card drawings, 860 by 540. `secrets` are the numbers: x, baseline, letter size and text. */
const cards = {
  "new identity card": {
    card: true, secrets: [[330, 212, 38, "200156701234"]],
    body: `<rect width="860" height="540" rx="28" fill="#dfeaf4"/><rect x="40" y="130" width="230" height="290" fill="#b8c4cf"/>
      <text x="40" y="80" font-size="34">NATIONAL IDENTITY CARD</text>
      <text x="330" y="290" font-size="30">Test Person</text><text x="330" y="350" font-size="26">Date of birth 2001.03.07</text>`,
  },
  "old identity card": {
    card: true, secrets: [[330, 212, 38, "915671234V"]],
    body: `<rect width="860" height="540" rx="28" fill="#efe3cf"/><rect x="40" y="130" width="230" height="290" fill="#b9ab95"/>
      <text x="40" y="80" font-size="34">IDENTITY CARD</text><text x="330" y="290" font-size="30">Test Person</text>`,
  },
  "student card": {
    card: false, secrets: [[330, 212, 36, "COHNDSE999F-123"], [330, 424, 32, "Tel 077 000 1234"]],
    body: `<rect width="860" height="540" rx="28" fill="#ffffff"/><rect width="860" height="100" fill="#23366f"/>
      <text x="40" y="66" font-size="38" fill="#fff">CAMPUS STUDENT CARD</text><rect x="40" y="130" width="230" height="290" fill="#c5cbd8"/>
      <text x="330" y="290" font-size="30">Test Student</text>`,
  },
  "bank card": {
    card: true, ink: "#f2f2f2", secrets: [[70, 336, 58, "4000 1234 5678 9010"]],
    body: `<rect width="860" height="540" rx="32" fill="#1f5b52"/><rect x="70" y="150" width="110" height="80" rx="12" fill="#d8bd6a"/>
      <text x="70" y="90" font-size="38" fill="#fff">TEST BANK</text>
      <text x="70" y="450" font-size="30" fill="#f2f2f2">TEST PERSON</text><text x="560" y="450" font-size="28" fill="#f2f2f2">09/30</text>`,
  },
  "phone label": {
    card: false, secrets: [[90, 320, 60, "071 000 4567"]],
    body: `<rect width="860" height="540" rx="10" fill="#fffdf2"/><text x="90" y="200" font-size="48">If found please call</text>`,
  },
  "email label": {
    card: false, secrets: [[60, 315, 46, "test.student@example.com"]],
    body: `<rect width="860" height="540" rx="10" fill="#f4f4f4"/><text x="60" y="200" font-size="48">This book belongs to</text>`,
  },
}
const text = ([x, y, size, value], ink = "#1b1b1b") =>
  `<text x="${x}" y="${y}" font-size="${size}" fill="${ink}">${value}</text>`

/** The width of a text as it is drawn here, because fonts differ between computers. */
async function widthOf(secret) {
  const drawing = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="200" font-family="Arial"><rect width="1200" height="200" fill="#fff"/>${text([20, 120, secret[2], secret[3]])}</svg>`
  const { info } = await sharp(Buffer.from(drawing)).trim().toBuffer({ resolveWithObject: true })
  return info.width
}

/** How the card lies in the photo. `size` is its width as a share of the photo. */
const views = {
  close: { size: 0.85, turn: 0 },
  "half the photo": { size: 0.5, turn: 3 },
  "a third of the photo": { size: 0.33, turn: -2 },
  "a fifth of the photo": { size: 0.2, turn: 0 },
  "turned 8 degrees": { size: 0.6, turn: 8 },
  "turned 20 degrees": { size: 0.6, turn: 20 },
  "turned 40 degrees": { size: 0.6, turn: 40 },
  "turned 90 degrees": { size: 0.6, turn: 90 },
  "upside down": { size: 0.6, turn: 180 },
  blurred: { size: 0.6, turn: 2, blur: 2.2 },
}

export async function drawCard(name, view) {
  const { body, secrets, card, ink } = cards[name]
  const { size, turn, blur } = views[view]
  const scale = (WIDTH * size) / 860
  const angle = (turn * Math.PI) / 180
  const place = (x, y) => {
    const [dx, dy] = [(x - 430) * scale, (y - 270) * scale]
    return {
      x: 0.5 + (dx * Math.cos(angle) - dy * Math.sin(angle)) / WIDTH,
      y: 0.5 + (dx * Math.sin(angle) + dy * Math.cos(angle)) / HEIGHT,
    }
  }
  const boards = Array.from({ length: 9 }, (_, index) => {
    const y = index * 140
    return `<rect y="${y}" width="${WIDTH}" height="137" fill="hsl(28 38% ${54 + (index % 3) * 3}%)"/><path d="M0 ${y + 50}Q800 ${y + 90} ${WIDTH} ${y + 40}" stroke="#8a6238" stroke-opacity=".3" stroke-width="3" fill="none"/>`
  }).join("")
  const picture = `<svg xmlns="http://www.w3.org/2000/svg" width="${WIDTH}" height="${HEIGHT}" font-family="Arial">${boards}
    <g transform="translate(${WIDTH / 2} ${HEIGHT / 2}) rotate(${turn}) scale(${scale}) translate(-430 -270)">${body}${secrets.map((secret) => text(secret, ink)).join("")}</g></svg>`
  const image = sharp(Buffer.from(picture))
  if (blur) image.blur(blur)
  return {
    photo: await image.jpeg({ quality: 82 }).toBuffer(),
    expectsCard: card,
    /** Points along each number. All of them have to be covered. */
    secrets: await Promise.all(
      secrets.map(async (secret) => {
        const [x, y, size] = secret
        const width = await widthOf(secret)
        return [0.02, 0.25, 0.5, 0.75, 0.98].map((part) => place(x + part * width, y - size * 0.35))
      })
    ),
  }
}

const inside = (covers, { x, y }) =>
  covers.some((area) => x >= area.x && x <= area.x + area.w && y >= area.y && y <= area.y + area.h)
export const hidden = (covers, points) => points.every((point) => inside(covers, point))

async function saveMarked(folder, name, photo, { covers, card }) {
  const { width, height } = await sharp(photo).metadata()
  const box = ({ x, y, w, h }, style) =>
    `<rect x="${x * width}" y="${y * height}" width="${w * width}" height="${h * height}" ${style}/>`
  const marks = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">${covers.map((area) => box(area, 'fill="#f00" fill-opacity=".45"')).join("")}${card ? box(card, 'fill="none" stroke="#00f" stroke-width="8"') : ""}</svg>`
  const marked = await sharp(photo).composite([{ input: Buffer.from(marks) }]).jpeg().toBuffer()
  await sharp(marked).resize(800).toFile(join(folder, name.replace(/\W+/g, "-") + ".jpg"))
}

const pictures = async (folder) =>
  Promise.all(
    (await readdir(folder)).filter((name) => /\.(jpe?g|png|webp)$/i.test(name)).map(async (name) => ({
      name, photo: await readFile(join(folder, name)),
    }))
  )

async function main() {
  const { values: options } = parseArgs({
    options: { faces: { type: "string" }, items: { type: "string", multiple: true, default: [] }, out: { type: "string" } },
  })
  if (options.out) await mkdir(options.out, { recursive: true })
  const checker = await openPhotoCheck()
  const times = []
  const look = async (name, photo) => {
    const result = await checker.check(photo)
    if (!result.complete) console.log("  not complete: " + name)
    times.push(result)
    if (options.out) await saveMarked(options.out, name, photo, result)
    return result
  }
  try {
    console.log("Personal numbers on drawn cards and labels: found / all, suggested whole card")
    for (const view of Object.keys(views)) {
      const row = []
      let [found, all] = [0, 0]
      for (const name of Object.keys(cards)) {
        const { photo, secrets, expectsCard } = await drawCard(name, view)
        const { covers, card } = await look(view + " " + name, photo)
        const good = secrets.filter((points) => hidden(covers, points)).length
        found += good
        all += secrets.length
        row.push(`${name} ${good}/${secrets.length}${expectsCard ? (card ? " card" : " no card") : card ? " CARD?" : ""}`)
      }
      console.log(`${view.padEnd(22)} ${found}/${all}   ${row.join(", ")}`)
    }
    if (options.faces) {
      console.log("\nFaces: found / all, other covers")
      for (const { name, photo } of await pictures(options.faces)) {
        const { faces, numbers } = await look("faces " + name, photo)
        console.log(`${name.padEnd(40)} ${faces}/${name.match(/-(\d+)\.\w+$/)?.[1]}   ${numbers}`)
      }
    }
    for (const folder of options.items) {
      const items = await pictures(folder)
      const wrong = []
      for (const { name, photo } of items) {
        const { faces, numbers, card } = await look("item " + name, photo)
        if (faces || numbers) wrong.push(`${name}: ${faces} faces, ${numbers} numbers${card ? ", card" : ""}`)
      }
      console.log(`\nOrdinary items in ${folder}: ${wrong.length} of ${items.length} have a cover`)
      for (const line of wrong) console.log("  " + line)
    }
    const sorted = times.map(({ ms }) => ms).sort((a, b) => a - b)
    console.log(`\nTime per photo: median ${sorted[sorted.length >> 1]} ms, longest ${sorted.at(-1)} ms.`)
    console.log(`Longest time in which the page did not react: ${Math.max(...times.map(({ stuck }) => stuck))} ms.`)
    console.log(`Requests to other sites that were tried: ${checker.problems.length}`)
  } finally {
    await checker.close()
  }
}

if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) await main()
