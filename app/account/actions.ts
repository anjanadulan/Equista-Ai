"use server"

import { revalidatePath } from "next/cache"
import { displayName } from "@/lib/auth/policy"
import { requireViewer } from "@/lib/auth/viewer"
import { getDatabase } from "@/lib/db"

type SaveResult = { error?: string; saved?: boolean }

export async function saveDisplayName(
  _previous: SaveResult,
  data: FormData
): Promise<SaveResult> {
  const viewer = await requireViewer("/account")
  const name = displayName(data.get("name"))
  if (!name) return { error: "Enter a display name up to 80 characters." }

  try {
    const sql = getDatabase()
    await sql`UPDATE equista.profiles SET display_name = ${name} WHERE id = ${viewer.id}`
  } catch {
    return { error: "Unable to save your display name. Try again." }
  }

  revalidatePath("/account")
  revalidatePath("/workspace", "layout")
  return { saved: true }
}
