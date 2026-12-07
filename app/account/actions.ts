"use server"

import { getTranslator } from "@/lib/i18n/server"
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
  const { t } = await getTranslator()
  const viewer = await requireViewer("/account")
  const name = displayName(data.get("name"))
  if (!name) return { error: t("errors.action.enterADisplayNameUpTo80") }

  try {
    const sql = getDatabase()
    await sql`UPDATE equista.profiles SET display_name = ${name} WHERE id = ${viewer.id}`
  } catch {
    return { error: t("errors.action.unableToSaveYourDisplayNameTry") }
  }

  revalidatePath("/account")
  revalidatePath("/workspace", "layout")
  return { saved: true }
}

type DeleteResult = { error?: string; deleted?: boolean }

// The unused argument is the previous useActionState result.
// eslint-disable-next-line @typescript-eslint/no-unused-vars
export async function deleteAccount(_previous: DeleteResult): Promise<DeleteResult> {
  const { t } = await getTranslator()
  const viewer = await requireViewer("/account")
  try {
    const result = await deleteAccountProfile(viewer.id)
    if (result === "active_claim") {
      return { error: t("errors.action.withdrawPendingClaimsAndResolveApprovedClaims") }
    }
    if (result !== "deleted") return { error: t("errors.action.accountDeletionIsUnavailable") }
  } catch {
    return { error: t("errors.action.accountDeletionFailedTryAgain") }
  }

  try {
    const { error } = await auth.deleteUser({})
    if (error) console.warn(t("errors.action.neonAuthIdentityDeletionRequiresFollowUp"))
  } catch {
    console.warn(t("errors.action.neonAuthIdentityDeletionRequiresFollowUp"))
  }

  try {
    const { error } = await auth.signOut()
    if (error && error.status !== 401) throw error
  } catch {
    return { deleted: true, error: t("errors.action.yourProfileWasDeletedSignOutTo") }
  }
  redirect("/workspace/sign-in")
}
