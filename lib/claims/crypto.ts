import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto"

const tagLength = 16

type SealedEvidence = {
  ciphertext: Buffer
  nonce: Buffer
  keyVersion: number
}

function keyring(configuration: string | undefined) {
  const entries: unknown = JSON.parse(configuration ?? "null")
  if (!entries || typeof entries !== "object" || Array.isArray(entries))
    throw new Error("Claim evidence keys are unavailable.")

  const keys = new Map<number, Buffer>()
  for (const [version, value] of Object.entries(entries)) {
    const numericVersion = Number(version)
    if (
      !/^[1-9]\d{0,9}$/.test(version) ||
      numericVersion > 2_147_483_647 ||
      typeof value !== "string" ||
      !/^[A-Za-z0-9_-]{43}$/.test(value)
    )
      throw new Error("Claim evidence keys are unavailable.")

    const key = Buffer.from(value, "base64url")
    if (key.length !== 32 || key.toString("base64url") !== value)
      throw new Error("Claim evidence keys are unavailable.")
    keys.set(numericVersion, key)
  }
  if (!keys.size) throw new Error("Claim evidence keys are unavailable.")
  return keys
}

export function sealEvidence(
  plaintext: string,
  configuration: string | undefined
): SealedEvidence {
  const keys = keyring(configuration)
  const keyVersion = Math.max(...keys.keys())
  const key = keys.get(keyVersion)!
  const nonce = randomBytes(12)
  const cipher = createCipheriv("aes-256-gcm", key, nonce)
  return {
    keyVersion,
    nonce,
    ciphertext: Buffer.concat([
      cipher.update(plaintext, "utf8"),
      cipher.final(),
      cipher.getAuthTag(),
    ]),
  }
}

export function openEvidence(
  evidence: SealedEvidence,
  configuration: string | undefined
) {
  const key = keyring(configuration).get(evidence.keyVersion)
  if (
    !key ||
    evidence.nonce.length !== 12 ||
    evidence.ciphertext.length <= tagLength
  )
    throw new Error("Claim evidence is unavailable.")

  const decipher = createDecipheriv("aes-256-gcm", key, evidence.nonce, {
    authTagLength: tagLength,
  })
  decipher.setAuthTag(evidence.ciphertext.subarray(-tagLength))
  return Buffer.concat([
    decipher.update(evidence.ciphertext.subarray(0, -tagLength)),
    decipher.final(),
  ]).toString("utf8")
}
