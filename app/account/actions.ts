"use server"

import { revalidatePath } from "next/cache"
import { redirect } from "next/navigation"
import { deleteAccountProfile } from "@/lib/account/delete"
import { displayName } from "@/lib/auth/policy"
import { auth } from "@/lib/auth/server"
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

type DeleteResult = { error?: string; deleted?: boolean }

// The unused argument is the previous useActionState result.
// eslint-disable-next-line @typescript-eslint/no-unused-vars
export async function deleteAccount(_previous: DeleteResult): Promise<DeleteResult> {
  const viewer = await requireViewer("/account")
  try {
    const result = await deleteAccountProfile(viewer.id)
    if (result === "active_claim") {
      return { error: "Withdraw pending claims and resolve approved claims before deleting your account." }
    }
    if (result !== "deleted") return { error: "Account deletion is unavailable." }
  } catch {
    return { error: "Account deletion failed. Try again." }
  }

  try {
    const { error } = await auth.deleteUser({})
    if (error) console.warn("Neon Auth identity deletion requires follow-up.")
  } catch {
    console.warn("Neon Auth identity deletion requires follow-up.")
  }

  try {
    const { error } = await auth.signOut()
    if (error && error.status !== 401) throw error
  } catch {
    return { deleted: true, error: "Your profile was deleted. Sign out to finish this session." }
  }
  redirect("/workspace/sign-in")
}
