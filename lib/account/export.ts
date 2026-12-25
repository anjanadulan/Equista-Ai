import "server-only"

import type { Viewer } from "@/lib/auth/viewer"
import { openEvidence } from "@/lib/claims/crypto"
import { exportAccountData } from "@/lib/account/repository"
import {
  openClaimAnswers,
  openDetails,
  submittedAnswers,
} from "@/lib/ownership/sealed"

export async function exportAccount(viewer: Viewer) {
  const data = await exportAccountData(viewer.id)
  if (!data) return null

  const keys = process.env.CLAIM_EVIDENCE_KEYS
  const { ownership, ...account } = data
  // Only the person's own answers are theirs to download. The expected answers and the
  // assessment belong to the finder and the reviewing custodian.
  const answers = new Map(
    ownership.claim_answers.map(({ claim_id, key_version, ...row }) => [
      claim_id,
      submittedAnswers(
        openClaimAnswers(claim_id, { ...row, keyVersion: key_version }, keys)
      ),
    ])
  )

  return {
    ...account,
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
            keys
          )
        : null,
      answers: answers.get(claim.id) ?? [],
    })),
    hidden_details: ownership.hidden_details.map(
      ({ report_id, key_version, ...row }) => ({
        report_id,
        details: openDetails(
          report_id,
          { ...row, keyVersion: key_version },
          keys
        ),
      })
    ),
  }
}
