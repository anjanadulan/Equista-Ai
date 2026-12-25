import "server-only"

import { getDatabase } from "@/lib/db"
import type { Locale } from "@/lib/i18n/locale"
import type { Role } from "@/lib/workspace/model"

export type AccountExportClaim = {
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

type SealedExport = { ciphertext: string; nonce: string; key_version: number }

export type AccountExportData = {
  profile: { id: string; display_name: string; role: string; created_at: string }
  reports: unknown[]
  claims: AccountExportClaim[]
  notifications: unknown[]
  match_alerts: unknown[]
  return_thanks: unknown[]
  reward_ledger: unknown[]
  ownership: {
    hidden_details: (SealedExport & { report_id: string })[]
    claim_answers: (SealedExport & { claim_id: string })[]
  }
}

export type ProfileRow = {
  display_name: string
  role: Role
  member_since: string
  deleted_at: unknown
  locale: unknown
}

export type DeleteAccountResult = "deleted" | "active_claim" | "unavailable"

export async function exportAccountData(
  actorId: string
): Promise<AccountExportData | null> {
  const [row] = await getDatabase()`
    SELECT equista.account_export(${actorId}) AS data,
      equista.account_ownership_export(${actorId}) AS ownership
  `
  return row.data
    ? ({ ...row.data, ownership: row.ownership } as AccountExportData)
    : null
}

export async function deleteAccountProfile(
  actorId: string
): Promise<DeleteAccountResult> {
  const [row] = await getDatabase()`SELECT equista.delete_account(${actorId}) AS result`
  return row.result as DeleteAccountResult
}

export async function updateDisplayName(actorId: string, name: string) {
  await getDatabase()`UPDATE equista.profiles SET display_name = ${name} WHERE id = ${actorId}`
}

export async function findProfile(id: string): Promise<ProfileRow | undefined> {
  const [profile] = await getDatabase()`
    SELECT display_name, role, created_at::text AS member_since, deleted_at, locale
    FROM equista.profiles
    WHERE id = ${id}
  `
  return profile as ProfileRow | undefined
}

export async function insertProfile(input: {
  id: string
  displayName: string
  createdAt: Date | string
}) {
  await getDatabase()`
      INSERT INTO equista.profiles (id, display_name, created_at)
      VALUES (${input.id}, ${input.displayName}, ${input.createdAt})
      ON CONFLICT (id) DO NOTHING
    `
}

export async function setProfileLocale(actorId: string, locale: Locale) {
  const [result] = await getDatabase()`
      SELECT equista.set_profile_locale(${actorId}, ${locale}) AS saved
    `
  return Boolean(result?.saved)
}
