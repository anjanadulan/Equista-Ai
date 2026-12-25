import assert from "node:assert/strict"
import { randomUUID } from "node:crypto"
import test from "node:test"
import sharp from "sharp"
import {
  parseReportInput,
  parseSearchInput,
  toCampusInput,
} from "../lib/reports/validation.ts"
import {
  issuePhotoGrant,
  verifyPhotoGrant,
} from "../lib/reports/photo-grant.ts"
import { normalizeReportPhoto } from "../lib/reports/photo-image.ts"

const eventAt = "2026-11-01T08:00"
const now = new Date("2026-11-01T10:00:00Z")
const actor = randomUUID()
const report = randomUUID()

function formInput(overrides = {}) {
  const data = new FormData()
  for (const [key, value] of Object.entries({
    id: report,
    kind: "Lost",
    title: "Blue bottle",
    summary: "Metal bottle",
    categoryId: randomUUID(),
    zoneId: randomUUID(),
    eventAt,
    ...overrides,
  }))
    data.set(key, value)
  return data
}

test("validates required report fields, maps campus time, and supports a text-only report", () => {
  const result = parseReportInput(formInput(), now)
  assert.equal(result.ok, true)
  assert.equal(result.value.eventAt, "2026-11-01T02:30:00.000Z")
  assert.equal(toCampusInput(result.value.eventAt), eventAt)
  assert.equal(result.value.photoMode, "keep")
  assert.equal(result.value.file, undefined)

  const invalid = parseReportInput(
    formInput({
      title: " ",
      summary: "Email lost@example.com",
      kind: "Other",
      zoneId: "invalid",
      eventAt: "2026-02-30T08:00",
      revision: "1.5",
    }),
    now
  )
  assert.equal(invalid.ok, false)
  assert.deepEqual(Object.keys(invalid.error.fields).sort(), [
    "eventAt",
    "kind",
    "revision",
    "summary",
    "title",
    "zoneId",
  ])
  assert.equal(
    parseReportInput(formInput({ eventAt: "2026-11-02T08:00" }), now).ok,
    false
  )
  assert.equal(
    parseReportInput(formInput({ title: "Bottle — 077 123 4567" }), now).ok,
    false
  )
})

test("rejects malformed search filters without running a broader search", () => {
  assert.deepEqual(
    parseSearchInput({ q: " blue  ", kind: "Found", page: "2" }),
    {
      q: "blue",
      kind: "Found",
      category: "",
      zone: "",
      page: 2,
      invalid: false,
    }
  )
  assert.equal(parseSearchInput({ category: "not-uuid" }).invalid, true)
  assert.equal(parseSearchInput({ q: ["one", "two"] }).invalid, true)
})

test("photo grants expire and are bound to viewer, report, revision, and variant", () => {
  const scope = { viewerId: actor, reportId: report, revision: 3, variant: "preview" }
  const time = 1000
  const secret = "test-only-photo-grant-secret-with-enough-bytes"
  const token = issuePhotoGrant(scope, secret, time)
  assert.equal(verifyPhotoGrant(token, scope, secret, time + 299_999), true)
  assert.equal(verifyPhotoGrant(token, scope, secret, time + 300_000), false)
  assert.equal(
    verifyPhotoGrant(token, { ...scope, viewerId: randomUUID() }, secret, time),
    false
  )
  assert.equal(
    verifyPhotoGrant(token, { ...scope, reportId: randomUUID() }, secret, time),
    false
  )
  assert.equal(
    verifyPhotoGrant(token, { ...scope, revision: 4 }, secret, time),
    false
  )
  assert.equal(
    verifyPhotoGrant(token, { ...scope, variant: "clear" }, secret, time),
    false
  )
  assert.equal(verifyPhotoGrant(token + "x", scope, secret, time), false)
})

test("decodes uploads, rejects spoofed or oversized files, strips metadata", async () => {
  const png = await sharp({
    create: { width: 24, height: 16, channels: 3, background: "blue" },
  })
    .withMetadata()
    .png()
    .toBuffer()
  const normalized = await normalizeReportPhoto(
    new File([png], "private-name.png", { type: "image/png" })
  )
  const meta = await sharp(normalized).metadata()
  assert.equal(meta.format, "webp")
  assert.equal(meta.exif, undefined)
  assert.equal(meta.icc, undefined)
  await assert.rejects(
    normalizeReportPhoto(new File([png], "wrong.jpg", { type: "image/jpeg" }))
  )
  await assert.rejects(
    normalizeReportPhoto(
      new File(["invalid"], "fake.webp", { type: "image/webp" })
    )
  )
  await assert.rejects(
    normalizeReportPhoto(
      new File([new Uint8Array(4 * 1024 * 1024 + 1)], "large.png", {
        type: "image/png",
      })
    )
  )
})

test("rejects null characters before sending text to PostgreSQL", () => {
  const corrupted = "Text\u0000 continues"
  const result = parseReportInput(
    formInput({
      title: corrupted,
      summary: corrupted,
      details: corrupted,
    }),
    now
  )
  assert.equal(result.ok, false)
  assert.deepEqual(Object.keys(result.error.fields).sort(), [
    "details",
    "summary",
    "title",
  ])
  assert.equal(parseSearchInput({ q: corrupted }).invalid, true)
})
