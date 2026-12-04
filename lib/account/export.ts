import "server-only"

import type { Viewer } from "@/lib/auth/viewer"
import { openEvidence } from "@/lib/claims/crypto"
import { getDatabase } from "@/lib/db"

type ExportClaim = {
  id: string
  status: string
  lost_report_id: string | null
  linked_lost_verified: boolean
  created_at: string
  sealed_evidence: {
    ciphertext: string
    nonce: string
    key_version: number
  } | null
}

type ExportData = {
  profile: { id: string; display_name: string; role: string; created_at: string }
  reports: unknown[]
  claims: ExportClaim[]
  notifications: unknown[]
  match_alerts: unknown[]
  return_thanks: unknown[]
  reward_ledger: unknown[]
}

export async function exportAccount(viewer: Viewer) {
  const sql = getDatabase()
  const [row] = await sql`SELECT equista.account_export(${viewer.id}) AS data`
  const data = row.data as ExportData | null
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
