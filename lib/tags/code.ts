import { createHash, createHmac } from "node:crypto"
import { TAG_ALPHABET } from "./input.ts"

export function deriveTagCode(id: string, secret: Buffer) {
  if (secret.length !== 32) throw new Error("A 32-byte tag code secret is required.")
  const bytes = createHmac("sha256", secret).update("equista:item-tag:v1:" + id).digest()
  let code = ""
  for (let bit = 0; bit < 100; bit += 5) {
    const offset = bit >> 3
    const word = (bytes[offset] << 8) | bytes[offset + 1]
    code += TAG_ALPHABET[(word >> (11 - (bit & 7))) & 31]
  }
  return code
}

export function hashTagCode(code: string) {
  return createHash("sha256").update(code).digest("hex")
}
