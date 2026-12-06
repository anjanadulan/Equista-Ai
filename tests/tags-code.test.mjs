import assert from "node:assert/strict"
import { createHash, randomUUID } from "node:crypto"
import test from "node:test"
import { workspaceReturnTo } from "../lib/auth/policy.ts"
import { deriveTagCode, hashTagCode } from "../lib/tags/code.ts"
import { normalizeTagCode, stripFinderContact } from "../lib/tags/input.ts"
import { encodeTagQr, tagQrSvg } from "../lib/tags/qr.ts"

test("QR matrices match Python qrcode 8.2 byte-mode M reference vectors", () => {
  const vectors = [
    ["EQUISTA", 21, "35a6a45a0d811526dff8c6ebfe6be87e3873dbc7f950551448342790ad1613ed"],
    ["x".repeat(15), 25, "57ca9909926a18667eb9d416f07f747d86a853433ad3d22f276ba684a58369c0"],
    ["x".repeat(27), 29, "34a38e49a5029ff1e292bad0385d95eadb9c1c55b8c2f4597af0018c1a1e149a"],
    ["https://equista.example/t/0123456789ABCDEFGHJK", 33, "f0fd28d08d23e04f52bd85b8e74a8b81618afd89b28418257dae5141fe29408e"],
    ["x".repeat(63), 37, "5c47e101af2f8f07704916e488b0dd52fdf311eeb9eddb82bd97b90cfed0749c"],
    ["x".repeat(100), 41, "3b1cbac996b5a950f7fb084505c80f58f5a2d87789861f63eb6c2d0a2337e9d0"],
  ]
  for (const [input, size, expected] of vectors) {
    const matrix = encodeTagQr(input)
    assert.equal(matrix.length, size)
    const bits = matrix.flat().map(Number).join("")
    assert.equal(createHash("sha256").update(bits).digest("hex"), expected)
    assert.match(tagQrSvg(input), new RegExp(`viewBox="0 0 ${size + 8} ${size + 8}"`))
  }
  assert.throws(() => encodeTagQr("é".repeat(54)), RangeError)
})

test("tag codes encode 100 bits with a 32-symbol alphabet and deterministic reprints", () => {
  const secret = Buffer.alloc(32, 123)
  const id = randomUUID()
  const samples = new Set(Array.from({ length: 256 }, () => deriveTagCode(randomUUID(), secret)))
  assert.equal(samples.size, 256)
  const alphabet = new Set([...samples].join(""))
  assert.equal(alphabet.size, 32)
  for (const code of samples) {
    assert.equal(code.length * Math.log2(alphabet.size), 100)
    assert.equal(normalizeTagCode(code), code)
  }
  const code = deriveTagCode(id, secret)
  assert.equal(deriveTagCode(id, secret), code)
  assert.notEqual(deriveTagCode(id, Buffer.alloc(32, 234)), code)
  assert.equal(hashTagCode(code).length, 64)
})

test("sign-in preserves only a canonical tag route", () => {
  const code = "0123456789ABCDEFGHJK"
  assert.equal(workspaceReturnTo("/t/" + code), "/t/" + code)
  assert.equal(workspaceReturnTo("/t/" + code.toLowerCase()), "/t/" + code)
  assert.equal(workspaceReturnTo("/workspace/tags"), "/workspace/tags")
  for (const malformed of [
    "/t/short", "/t/" + code + "/", "/t/" + code + "?x=1", "/t/" + code + "#",
    "/t/../t/" + code, "/t/../workspace/reports", "/t/%30" + code.slice(1), "//elsewhere/t/" + code,
    "/t/" + code.slice(0, -1) + "I",
  ]) {
    assert.equal(workspaceReturnTo(malformed), "/workspace/dashboard")
  }
})

test("finder messages remove contact details while keeping found-item context", () => {
  assert.equal(stripFinderContact("At lab. me@student.nibm.lk / +94 (77) 123-4567 / 077 123 4567"),
    "At lab. [removed] / [removed] / [removed]")
  assert.equal(stripFinderContact("Phone 1234567"), "Phone […]")
  assert.equal(stripFinderContact("Beside bench 12"), "Beside bench 12")
})
