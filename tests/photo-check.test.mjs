import assert from "node:assert/strict"
import { execFileSync } from "node:child_process"
import { createHash } from "node:crypto"
import { copyFile, mkdir, mkdtemp, readdir, readFile, rm, symlink, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { dirname, join } from "node:path"
import test from "node:test"
import sharp from "sharp"

import {
  coverStatus,
  isEmpty,
  joinLines,
  overlap,
  personalNumber,
  planCovers,
  tiltsOf,
  turnBack,
  turnedSize,
} from "../components/ui/photo-check-model.ts"
import { copiedFiles } from "../scripts/photo-check-files.mjs"

const root = new URL("../", import.meta.url)

test("lines with a personal number are recognised, also with letters read for digits", () => {
  const lines = {
    nic: ["200156701234", "NIC 2001 567 01234", "915671234V", "91567I234 V", "No: 2OO156701234"],
    phone: ["Tel 077 123 4567", "+94 77 123 4567", "0112345678", "O77l234567"],
    student: ["COHNDSE261F-002", "Student ID: 12345", "Index No 2023/IT/104"],
    email: ["test.student@example.com", "me @ example . lk"],
    bankCard: ["4000 1234 5678 9010", "3782 822463 10005"],
  }
  for (const [kind, texts] of Object.entries(lines))
    for (const text of texts) assert.equal(personalNumber(text), kind, text)
})

test("ordinary print on things is left alone", () => {
  for (const text of [
    "", "CASIO fx-991ES PLUS", "750 ml", "Made in China 2019", "5 000159 407236", "S/N 81240", "Lanka Rain", "12.03.2026",
    "Student ID", "100% cotton 40", "ISBN 978 0 306 40615 7", "Model A2633", "Input 100-240V 50/60Hz",
  ])
    assert.equal(personalNumber(text), null, text)
})

const line = (text, x, y, w = 0.1, h = 0.04) => ({ text, area: { x, y, w, h } })

test("groups beside each other are read as one line, and other lines stay apart", () => {
  const lines = joinLines([
    line("9010", 0.52, 0.3), line("4000", 0.1, 0.3), line("5678", 0.38, 0.3), line("1234", 0.24, 0.3), line("TEST", 0.1, 0.5),
  ])
  assert.deepEqual(lines.map(({ text }) => text).sort(), ["4000 1234 5678 9010", "TEST"])
})

test("a cover hides the whole line and the whole face, and a card is suggested only for card numbers", () => {
  const face = { x: 0.2, y: 0.3, w: 0.1, h: 0.1 }
  const number = line("Tel 077 123 4567", 0.4, 0.4, 0.3)
  const label = planCovers([], [number, line("If found please call", 0.4, 0.3, 0.3)])
  assert.deepEqual([label.faces, label.numbers, label.card], [0, 1, null])
  assert.ok(overlap(label.covers[0], number.area) > 0.99)

  // The same line read twice, from two turns of the photo, needs one cover.
  assert.equal(planCovers([], [number, line("077 123 4567", 0.41, 0.4, 0.28)]).covers.length, 1)

  // Read at a worse angle, it is often joined with its neighbours. A second number there counts.
  const wide = (text) => planCovers([], [number, line(text, 0.2, 0.2, 0.7, 0.5)]).covers[0]
  assert.ok(wide("If found Tel 077-123 4567 call").w < 0.31)
  for (const text of ["Tel 077 123 4567 me@example.com", "Tel 077 123 4567 or 0112345678", "Tel 077 123 4561"])
    assert.ok(wide(text).w > 0.69, text)

  const card = planCovers([face], [line("COHNDSE261F-002", 0.4, 0.3, 0.3), line("Test Student", 0.4, 0.5, 0.3)])
  assert.equal(card.covers.length, 2)
  for (const area of [face, { x: 0.4, y: 0.5, w: 0.3, h: 0.04 }]) assert.ok(overlap(card.card, area) > 0.99)
  assert.ok(planCovers([], [line("200156701234", 0.4, 0.3, 0.3)]).card)
  assert.deepEqual(planCovers([], [line("CASIO", 0.4, 0.3)]), { faces: 0, numbers: 0, covers: [], card: null })
})

test("every number on a tilted card is covered, and the kind of each still counts", () => {
  const photo = { width: 1600, height: 1200 }
  for (const angle of [0, 4, 8, 20, 40, 75]) {
    const turned = turnedSize(photo, angle)
    const read = (text, y, w, more = 0) => {
      const area = { x: turned.width / 2 - 300 - more, y: turned.height / 2 + y - more, w: w + 2 * more, h: 60 + 2 * more }
      return { text, area: turnBack(area, photo, angle) }
    }
    const lines = [read("NIC 200156701234", 0, 600), read("Phone: 071 000 4567", 75, 450)]
    for (const seen of [lines, lines.toReversed(), [...lines, read("200156701234", 0, 600, 4)]]) {
      const { covers, card } = planCovers([], seen)
      assert.ok(covers.length <= 2, String(angle))
      for (const { area } of lines)
        assert.ok(covers.some((cover) => cover.w >= area.w - 1e-9 && overlap(cover, area) > 0.999), String(angle))
      assert.ok(card)
    }
  }
})

test("a photo is called clear only when it was checked and nothing was found", () => {
  const cover = { x: 0.2, y: 0.2, w: 0.3, h: 0.1 }
  const check = { faces: 0, numbers: 1, covers: [cover], card: null, complete: true }
  assert.equal(coverStatus(check, [cover]), "automatic")
  assert.equal(coverStatus(check, []), "uncovered")
  assert.equal(coverStatus(check, [{ x: 0.7, y: 0.7, w: 0.2, h: 0.2 }]), "own")
  assert.equal(coverStatus({ ...check, covers: [] }, []), "clear")
  assert.equal(coverStatus({ ...check, covers: [], complete: false }, []), "unchecked")
  assert.equal(coverStatus(null, []), "unchecked")
})

test("an empty canvas is noticed, and a black or partly transparent photo is not one", () => {
  assert.equal(isEmpty(new Uint8ClampedArray(16)), true)
  assert.equal(isEmpty(Uint8ClampedArray.of(0, 0, 0, 255, 0, 0, 0, 0)), false)
})

test("an area found in the turned photo comes back to its place", () => {
  const photo = { width: 400, height: 300 }
  assert.deepEqual(turnedSize(photo, 90), { width: 300, height: 400 })
  const back = turnBack({ x: 0, y: 0, w: 30, h: 40 }, photo, 90)
  for (const [key, value] of Object.entries({ x: 0, y: 0.9, w: 0.1, h: 0.1 }))
    assert.ok(Math.abs(back[key] - value) < 1e-9, `${key}: ${back[key]}`)
})

test("the tilt of a card is measured from its edges", async () => {
  for (const turn of [0, 12, -20, 33]) {
    const drawing = `<svg xmlns="http://www.w3.org/2000/svg" width="500" height="375"><rect width="500" height="375" fill="#776"/>
      <g transform="rotate(${turn} 250 187)"><rect x="120" y="100" width="260" height="165" fill="#fff"/><rect x="150" y="150" width="150" height="8"/></g></svg>`
    const { data, info } = await sharp(Buffer.from(drawing)).ensureAlpha().raw().toBuffer({ resolveWithObject: true })
    assert.ok(Math.abs(tiltsOf(data, info)[0] - turn) <= 2, `${turn}: ${tiltsOf(data, info)}`)
  }
})

test("the files on our site are those of the installed packages, and the models are unchanged", async () => {
  for (const [name, source] of Object.entries(copiedFiles))
    assert.ok(
      (await readFile(new URL("public/photo-check/" + name, root))).equals(await readFile(new URL("node_modules/" + source, root))),
      name
    )
  for (const [name, hash] of [
    ["blaze_face_short_range.tflite", "b4578f35940bf5a1a655214a1cce5cab13eba73c1297cd78e1a04c2380b0152f"],
    ["eng.traineddata", "45b4cb346724ac1774f1c36f42f182b887bcdb28ebe63e6fff90ac41f3fcff91"],
  ])
    assert.equal(createHash("sha256").update(await readFile(new URL("public/photo-check/" + name, root))).digest("hex"), hash, name)
})

test("the files are also copied when the project is opened through a linked folder", async () => {
  const folder = await mkdtemp(join(tmpdir(), "photo-check-"))
  try {
    const project = join(folder, "project")
    for (const source of Object.values(copiedFiles)) {
      await mkdir(dirname(join(project, "node_modules", source)), { recursive: true })
      await writeFile(join(project, "node_modules", source), "x")
    }
    await mkdir(join(project, "scripts"))
    await writeFile(join(project, "package.json"), '{"type":"module"}')
    await copyFile(new URL("scripts/photo-check-files.mjs", root), join(project, "scripts/photo-check-files.mjs"))
    await symlink(project, join(folder, "link"), "junction")
    execFileSync(process.execPath, [join(folder, "link/scripts/photo-check-files.mjs")])
    assert.deepEqual(await readdir(join(project, "public/photo-check")), Object.keys(copiedFiles).sort())
  } finally {
    await rm(folder, { recursive: true, force: true })
  }
})

// Opt-in, like the other browser tests: set EQUISTA_CHROMIUM to a local Chrome or Edge.
test("in a browser, numbers on a drawn card are covered and nothing goes to another site", { skip: !process.env.EQUISTA_CHROMIUM }, async () => {
  const { drawCard, hidden, openPhotoCheck } = await import("../evaluation/photo-check.mjs")
  const checker = await openPhotoCheck()
  try {
    const { photo, secrets } = await drawCard("new identity card", "half the photo")
    const found = await checker.check(photo)
    assert.equal(found.complete, true)
    assert.ok(secrets.every((points) => hidden(found.covers, points)))
    assert.ok(found.card)
    // A tilted label with two lines close together.
    const size = { width: 1600, height: 1200 }
    const label = `<svg xmlns="http://www.w3.org/2000/svg" width="1600" height="1200" font-family="Arial" font-size="48"><rect width="1600" height="1200" fill="#8a7a62"/>
      <g transform="rotate(10 800 600)"><rect x="350" y="380" width="900" height="440" fill="#fffdf2"/><text x="400" y="590">test.student@example.com</text><text x="400" y="665">Phone: 071 000 4567</text></g></svg>`
    const { covers } = await checker.check(await sharp(Buffer.from(label)).jpeg().toBuffer())
    const turned = turnedSize(size, -10)
    for (const y of [555, 630]) {
      const line = turnBack({ x: turned.width / 2 - 400, y: turned.height / 2 + y - 600, w: 400, h: 30 }, size, -10)
      assert.ok(covers.some((cover) => cover.w > line.w && overlap(cover, line) > 0.98), String(y))
    }
    const plain = await sharp({ create: { width: 800, height: 600, channels: 3, background: "#887" } }).jpeg().toBuffer()
    assert.deepEqual((await checker.check(plain)).covers, [])
    // A browser draws nothing at all when a photo is too large for it.
    await checker.page.run(() => {
      const { prototype } = CanvasRenderingContext2D
      window.drawImage = prototype.drawImage
      prototype.drawImage = () => {}
    })
    await assert.rejects(checker.check(photo))
    await checker.page.run(() => { CanvasRenderingContext2D.prototype.drawImage = window.drawImage })
    // A file that is no photo is reported as not checked. It never stops the form.
    await assert.rejects(checker.check(Buffer.from("no photo")))
    assert.deepEqual(checker.problems, [])
    // The list does notice an attempt.
    await checker.page.run(() => fetch("https://example.com/").catch(() => {}))
    await checker.page.until(async () => checker.problems.length > 0, "the report of a refused request", 5000)
  } finally {
    await checker.close()
  }
})
