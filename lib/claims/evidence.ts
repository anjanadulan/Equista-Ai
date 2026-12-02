import "server-only"

import { getDatabase } from "@/lib/db"
import { openEvidence } from "./crypto"

export async function readClaimEvidence(actorId: string, claimId: string) {
  const sql = getDatabase()
  const [row] = await sql`
    SELECT encode(ciphertext, 'hex') AS ciphertext, encode(nonce, 'hex') AS nonce, key_version AS "keyVersion"
    FROM equista.read_claim_evidence(${actorId}, ${claimId})
  `
  if (!row) return null
  try {
    return openEvidence(
      {
        ciphertext: Buffer.from(row.ciphertext, "hex"),
        nonce: Buffer.from(row.nonce, "hex"),
        keyVersion: row.keyVersion,
      },
      process.env.CLAIM_EVIDENCE_KEYS
    )
  } catch {
    return null
  }
}
