import { cookies } from "next/headers"
import type { ReactNode } from "react"
import { WorkspaceShell } from "@/components/workspace/shell"
import { LanguageSwitcher } from "@/components/language-switcher"
import { readViewer } from "@/lib/auth/viewer"
import { countUnreadInbox } from "@/lib/notifications/repository"
import { readReviewCounts } from "./dashboard/data"

export default async function WorkspaceLayout({
  children,
}: {
  children: ReactNode
}) {
  const { viewer } = await readViewer()
  if (!viewer) return children

  const { id, name, role } = viewer
  const [unread, review, cookieStore] = await Promise.all([
    countUnreadInbox(id),
    role === "Custodian" ? readReviewCounts(id) : null,
    cookies(),
  ])
  return (
    <WorkspaceShell
      account={{ name, role }}
      unread={unread}
      pending={review?.pending}
      listings={review?.listings}
      collapsed={cookieStore.get("equista_sidebar")?.value === "icons"}
      languageSwitcher={<LanguageSwitcher compact />}
      languageChoices={<LanguageSwitcher />}
    >
      {children}
    </WorkspaceShell>
  )
}
