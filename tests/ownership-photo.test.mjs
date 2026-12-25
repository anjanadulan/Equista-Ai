import assert from "node:assert/strict"
import { randomUUID } from "node:crypto"
import test from "node:test"
import sharp from "sharp"

import { blurredPreview } from "../lib/reports/photo-preview.ts"
import { deskTestKeySql, deskTestPinSql } from "./desk-fixtures.mjs"
import { ownershipFixture } from "./ownership-fixture.mjs"

/** A red card with fine black text-like stripes in one corner. */
function samplePhoto(stripes = true, width = 640, height = 480) {
  const pixels = Buffer.alloc(width * height * 3)
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const ink = stripes && x < 200 && y < 100 && x % 4 < 2
      pixels.set(ink ? [0, 0, 0] : [220, 20, 30], (y * width + x) * 3)
    }
  return sharp(pixels, { raw: { width, height, channels: 3 } }).webp({ lossless: true }).toBuffer()
}

test("the preview keeps a few grey dots and nothing else", async () => {
  const photo = await samplePhoto()
  const preview = await blurredPreview(photo)
  const metadata = await sharp(preview).metadata()
  assert.deepEqual([metadata.format, metadata.width, metadata.height], ["webp", 320, 240])
  assert.deepEqual([metadata.exif, metadata.icc, metadata.xmp], [undefined, undefined, undefined])
  assert.notDeepEqual(preview, photo)
  assert.ok(preview.length < 2000, "a blurred frame needs very few bytes: " + preview.length)

  const { data, info } = await sharp(preview).raw().toBuffer({ resolveWithObject: true })
  let colour = 0
  let edge = 0
  for (let index = 0; index < data.length; index += info.channels) {
    colour = Math.max(colour, Math.abs(data[index] - data[index + 1]), Math.abs(data[index] - data[index + 2]))
    if ((index / info.channels) % info.width > 0)
      edge = Math.max(edge, Math.abs(data[index] - data[index - info.channels]))
  }
  assert.ok(colour <= 3, "no usable colour: " + colour)
  assert.ok(edge <= 8, "no edges: " + edge)

  // Reducing the preview to its dots and enlarging it again gives the same picture back.
  const dots = await sharp(preview).resize(8, 6, { kernel: "cubic" }).raw().toBuffer()
  const again = await sharp(dots, { raw: { width: 8, height: 6, channels: info.channels } })
    .resize(info.width, info.height, { kernel: "cubic" }).raw().toBuffer()
  const error = again.reduce((sum, item, index) => sum + Math.abs(item - data[index]), 0) / again.length
  assert.ok(error < 6, "average difference " + error)
})

test("photos that differ only in fine detail or in colour give nearly the same preview", async () => {
  const flat = async (background) =>
    blurredPreview(await sharp({ create: { width: 600, height: 600, channels: 3, background } }).png().toBuffer())
  // Two colours with the same brightness.
  assert.deepEqual(await flat({ r: 255, g: 0, b: 0 }), await flat({ r: 54 + 73, g: 54 + 73, b: 54 + 73 }))
  const tiny = await blurredPreview(await sharp({ create: { width: 3, height: 1, channels: 4, background: "#0000" } }).png().toBuffer())
  assert.equal((await sharp(tiny).metadata()).format, "webp")
})

test("photo access for every role and claim state", async (t) => {
  const f = await ownershipFixture(t)
  const lost = await f.report(f.owner, "Lost", { photo: true })
  const fake = await f.report(f.impostor, "Lost")
  const found = await f.report(f.finder, "Found")
  const access = async (name, report = found, revision = 1) =>
    (await f.rows("SELECT variant FROM equista.report_photo_access($1,$2,$3)", [f[name], report, revision]))[0]?.variant ?? null
  const everyone = async (report = found) =>
    Object.fromEntries(await Promise.all(
      ["owner", "finder", "impostor", "reviewer", "rival", "admin"].map(async (name) => [name, await access(name, report)])
    ))
  const submit = (name, linked = null, item = found) => {
    const id = randomUUID()
    return f.value(
      `SELECT equista.submit_claim($1,$2,$3,$4,NULL,NULL,decode(repeat('aa',17),'hex'),substring(uuid_send($2::uuid) for 12),1)`,
      [f[name], id, item, linked]
    ).then((result) => (assert.equal(result, "saved"), id))
  }
  const decide = (claim, decision, linked = null) =>
    f.value(`SELECT equista.decide_claim($1,$2,$3,'Checked',1,$4,false,${deskTestKeySql})`, [f.reviewer, claim, decision, linked])
  const nobody = { owner: null, finder: null, impostor: null, reviewer: null, rival: null, admin: null }

  // Nobody but the owner without a match.
  assert.deepEqual(await everyone(), { ...nobody, finder: "clear" })
  assert.deepEqual(await everyone(lost), { ...nobody, owner: "clear" })

  // A match gives both sides a preview: a fake lost report and a fake found report gain nothing.
  await f.match(lost, found)
  const fakeMatch = await f.match(fake, found)
  assert.deepEqual(await everyone(), { ...nobody, finder: "clear", owner: "preview", impostor: "preview" })
  assert.deepEqual(await everyone(lost), { ...nobody, owner: "clear", finder: "preview" })
  assert.equal(await access("impostor", lost), null)
  assert.equal(await access("owner", found, 2), null)

  // The matches screen follows the same rule.
  const { listReportSuggestions, matchPhoto } = f.load("lib/matching/repository.ts")
  const [suggestion] = await listReportSuggestions(f.owner, lost)
  assert.deepEqual(matchPhoto(suggestion), { reportId: found, revision: 1, variant: "preview" })

  assert.equal(await f.value("SELECT equista.save_match_feedback($1,$2,$3,'rejected','different_item')", [f.impostor, fake, fakeMatch]), true)
  assert.equal(await access("impostor"), null, "a dismissed match loses its preview")

  // Pending: custodians without a claim of their own see both photos, claimants still do not.
  const pending = await submit("owner", lost)
  assert.deepEqual(await everyone(), { ...nobody, finder: "clear", owner: "preview", reviewer: "clear", rival: "clear" })
  assert.deepEqual(await everyone(lost), { ...nobody, owner: "clear", finder: "preview", reviewer: "clear", rival: "clear" })
  const rivalClaim = await submit("rival")
  assert.equal(await access("rival"), null)
  assert.equal(await access("rival", lost), null)
  assert.equal(await access("reviewer"), "clear")

  // Approved, revoked, approved again and handed over.
  assert.equal(await decide(pending, "approve", 1), "saved")
  assert.equal(await access("owner"), "clear")
  assert.equal(await access("finder", lost), "preview")
  assert.equal(await access("rival"), null)
  assert.equal(await decide(pending, "revoke"), "saved")
  assert.equal(await access("owner"), "preview")
  const second = await submit("owner", lost)
  assert.equal(await decide(second, "approve", 1), "saved")
  await f.rows("UPDATE equista.reports SET hidden = true, moderation_reason = 'Checked' WHERE id = $1", [found])
  assert.equal(await access("owner"), null, "hidden listings close for claimants")
  assert.equal(await access("reviewer"), "clear")
  await f.rows("UPDATE equista.reports SET hidden = false, moderation_reason = 'Checked' WHERE id = $1", [found])
  assert.equal(
    await f.value(`SELECT equista.record_handover($1,$2,$3,'Completed',now(),NULL,${deskTestPinSql("$2")},${deskTestKeySql})`, [f.reviewer, second, randomUUID()]),
    "saved"
  )
  assert.deepEqual(await everyone(), { ...nobody, finder: "clear", owner: "clear", reviewer: "clear" })
  assert.equal(await f.value("SELECT status FROM equista.claims WHERE id=$1", [rivalClaim]), "Rejected")

  await f.rows("INSERT INTO equista.purged_photos (object_key) SELECT object_key FROM equista.report_photos WHERE report_id=$1", [found])
  assert.deepEqual(await everyone(), nobody)
})

test("a photo without matching consent stays private, but its custodian can review it", async (t) => {
  const f = await ownershipFixture(t)
  const lost = await f.report(f.owner, "Lost")
  const found = await f.report(f.finder, "Found", { approved: false })
  await f.match(lost, found)
  const access = (name) => f.value("SELECT variant FROM equista.report_photo_access($1,$2,1)", [f[name], found])
  assert.equal(await access("owner"), undefined)
  assert.equal(
    await f.value(
      `SELECT equista.submit_claim($1,$2,$3,NULL,NULL,NULL,decode(repeat('aa',17),'hex'),decode(repeat('ab',12),'hex'),1)`,
      [f.owner, randomUUID(), found]
    ),
    "saved"
  )
  assert.equal(await access("owner"), undefined)
  assert.equal(await access("reviewer"), "clear")
})

test("the photo route serves the right bytes, binds grants to the variant and audits reviews", async (t) => {
  const f = await ownershipFixture(t)
  const lost = await f.report(f.owner, "Lost")
  const found = await f.report(f.finder, "Found")
  await f.match(lost, found)
  const original = await samplePhoto()
  f.blobs.set("reports/" + found + "/photo.webp", original)
  const { GET } = f.load("app/api/reports/[id]/photo/route.ts")
  const url = "https://equista.test/api/reports/" + found + "/photo?revision=1"
  const params = { params: Promise.resolve({ id: found }) }
  const open = async (name) => {
    f.signIn(name)
    const redirect = await GET(new Request(url), params)
    if (redirect.status !== 307) return { status: redirect.status }
    const location = new URL(redirect.headers.get("location"), url).href
    const response = await GET(new Request(location), params)
    return { status: response.status, location, response, bytes: Buffer.from(await response.arrayBuffer()) }
  }
  const audits = () => f.value("SELECT count(*)::int FROM equista.audit_events WHERE action='report_photo_opened'")

  const finder = await open("finder")
  assert.deepEqual(finder.bytes, original)
  const matched = await open("owner")
  assert.equal(matched.status, 200)
  assert.notDeepEqual(matched.bytes, original)
  assert.deepEqual(matched.bytes, await blurredPreview(original))
  for (const { response } of [finder, matched]) {
    assert.equal(response.headers.get("cache-control"), "private, no-store")
    assert.equal(response.headers.get("content-type"), "image/webp")
    assert.equal(response.headers.get("x-content-type-options"), "nosniff")
  }
  assert.equal((await open("impostor")).status, 404)
  assert.equal((await open("reviewer")).status, 404)
  // Somebody else's grant is useless.
  f.signIn("owner")
  assert.equal((await GET(new Request(finder.location), params)).status, 404)
  assert.equal(await audits(), 0)

  const claim = randomUUID()
  await f.value("SELECT equista.submit_claim($1,$2,$3,NULL,NULL,NULL,decode(repeat('aa',17),'hex'),decode(repeat('ab',12),'hex'),1)", [f.owner, claim, found])
  assert.deepEqual((await open("reviewer")).bytes, original)
  await open("reviewer")
  assert.deepEqual(await f.rows("SELECT actor_id, subject_type, subject_id, outcome FROM equista.audit_events WHERE action='report_photo_opened'"),
    [{ actor_id: f.reviewer, subject_type: "report", subject_id: found, outcome: {} }])

  // Approval switches the claimant to the clear photo, and the preview grant stops working.
  assert.equal(await f.value(`SELECT equista.decide_claim($1,$2,'approve','Checked',1,NULL,false,${deskTestKeySql})`, [f.reviewer, claim]), "saved")
  f.signIn("owner")
  assert.equal((await GET(new Request(matched.location), params)).status, 404)
  assert.deepEqual((await open("owner")).bytes, original)
  assert.equal(await audits(), 1)

  f.session.viewer = null
  assert.equal((await GET(new Request(url), params)).status, 404)
})
