import assert from "node:assert/strict"
import { createHash } from "node:crypto"
import test from "node:test"
import { handoverQrPath } from "../lib/desk/qr.ts"

test("handover QR matches a reference Model 2 v6-L symbol including the quiet zone", () => {
  const url = "https://equista.example/workspace/desk/scan/0123456789abcdef0123456789abcdef"
  const path = handoverQrPath(url)
  assert.ok(path)
  const matrix = new Uint8Array(49 * 49)
  for (const match of path.matchAll(/M(\d+),(\d+)h1v1h-1z/g))
    matrix[Number(match[2]) * 49 + Number(match[1])] = 1
  // Python qrcode, byte mode, version 6, level L, mask 0, four-module border.
  assert.equal(createHash("sha256").update(matrix).digest("hex"),
    "f0177d03bb6a3bf255490fd81655e3f947969f22e7d894f45ec82a17321e1645")
  assert.ok(handoverQrPath("x".repeat(134)))
  assert.equal(handoverQrPath("x".repeat(135)), null)
})
