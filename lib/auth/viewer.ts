import "server-only"

import { redirect } from "next/navigation"
import { cache } from "react"

import { getVerifiedAuthSession } from "@/lib/auth/server"
import {
  campusEmail,
  displayName,
  hasWorkspaceRole,
  signInFor,
} from "@/lib/auth/policy"
import { getDatabase } from "@/lib/db"
import { isLocale, type Locale } from "@/lib/i18n/locale"
import type { Account, Role } from "@/lib/workspace/model"

export type Viewer = Account & { memberSince: string; locale: Locale | null }

type ViewerResult =
  | { status: "signed-out" | "ineligible"; viewer: null }
  | { status: "eligible"; viewer: Viewer }

export const readViewer = cache(async (): Promise<ViewerResult> => {
  const { data: session, error } = await getVerifiedAuthSession()
  if (error && error.status !== 401) {
    throw new Error("Unable to verify the current session.")
  }
  if (!session?.user) return { status: "signed-out", viewer: null }

  const { user } = session
  const email = campusEmail(user.email)
  if (!email || !user.emailVerified)
    return { status: "ineligible", viewer: null }

  const sql = getDatabase()
  const loadProfile = () => sql`
    SELECT display_name, role, created_at::text AS member_since, deleted_at, locale
    FROM equista.profiles
    WHERE id = ${user.id}
  `
  let [profile] = await loadProfile()
  if (!profile) {
    await sql`
      INSERT INTO equista.profiles (id, display_name, created_at)
      VALUES (${user.id}, ${displayName(user.name) ?? email.slice(0, 80)}, ${user.createdAt})
      ON CONFLICT (id) DO NOTHING
    `
    const [current] = await loadProfile()
    profile = current
  }
  if (!profile) throw new Error("Unable to load the current profile.")
  if (profile.deleted_at) return { status: "ineligible", viewer: null }

  return {
    status: "eligible",
    viewer: {
      id: user.id,
      email,
      name: profile.display_name,
      role: profile.role,
      memberSince: profile.member_since,
      locale: isLocale(profile.locale) ? profile.locale : null,
    },
  }
})

export async function requireViewer(
  next: string,
  role?: Role
): Promise<Viewer> {
  const { status, viewer } = await readViewer()
  if (status === "signed-out") redirect(signInFor(next))
  if (!viewer || !hasWorkspaceRole(viewer, role)) {
    redirect("/workspace/access-restricted")
  }
  return viewer
}
