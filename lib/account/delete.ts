import "server-only"

import { getDatabase } from "@/lib/db"

export async function deleteAccountProfile(actorId: string) {
  const sql = getDatabase()
  const [row] = await sql`SELECT equista.delete_account(${actorId}) AS result`
  return row.result as "deleted" | "active_claim" | "unavailable"
}
