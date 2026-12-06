import "server-only"

import { getDatabase } from "@/lib/db"
import { isReportId } from "@/lib/reports/validation"

export function handoverKeyHex() {
  const value = process.env.HANDOVER_CODE_KEY
  if (!value || !/^[A-Za-z0-9_-]{43}$/.test(value)) return null
  const key = Buffer.from(value, "base64url")
  return key.length === 32 && key.toString("base64url") === value
    ? key.toString("hex")
    : null
}

export async function getClaimantHandoverCode(actor: string, id: string) {
  const key = handoverKeyHex()
  if (!key || !isReportId(id)) return null
  const sql = getDatabase()
  const [row] = await sql`
    SELECT pin, token, expires_at AS "expiresAt"
    FROM equista.desk_handover_code_for_claimant(${actor}, ${id}, decode(${key}, 'hex'))
  `
  return (row as { pin: string; token: string; expiresAt: string | Date } | undefined) ?? null
}

export async function resolveHandoverScan(actor: string, token: string) {
  const key = handoverKeyHex()
  if (!key || !/^[0-9a-f]{32}$/.test(token)) return null
  const sql = getDatabase()
  const [row] = await sql`
    SELECT id, pin FROM equista.desk_handover_scan(${actor}, ${token}, decode(${key}, 'hex'))
  `
  return (row as { id: string; pin: string } | undefined) ?? null
}

export function handoverScanUrl(token: string) {
  const origin = process.env.HANDOVER_PUBLIC_ORIGIN
  if (!origin) return null
  try {
    const url = new URL(origin)
    if (url.protocol !== "https:" && !(url.protocol === "http:" && url.hostname === "localhost"))
      return null
    return new URL("/workspace/desk/scan/" + token, url.origin).href
  } catch {
    return null
  }
}
