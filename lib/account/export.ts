import "server-only"

import type { Viewer } from "@/lib/auth/viewer"
import { openEvidence } from "@/lib/claims/crypto"
import { exportAccountData } from "@/lib/account/repository"

export async function exportAccount(viewer: Viewer) {
  const data = await exportAccountData(viewer.id)
  if (!data) return null

  return {
    ...data,
    profile: { ...data.profile, email: viewer.email },
    claims: data.claims.map(({ sealed_evidence, ...claim }) => ({
      ...claim,
      evidence: sealed_evidence
        ? openEvidence(
            {
              ciphertext: Buffer.from(sealed_evidence.ciphertext, "hex"),
              nonce: Buffer.from(sealed_evidence.nonce, "hex"),
              keyVersion: sealed_evidence.key_version,
            },
            process.env.CLAIM_EVIDENCE_KEYS
          )
        : null,
    })),
  }
}
