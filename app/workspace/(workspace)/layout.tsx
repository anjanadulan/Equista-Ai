import type { ReactNode } from "react"
import { WorkspaceShell } from "@/components/workspace/shell"
import { LanguageSwitcher } from "@/components/language-switcher"
import { readViewer } from "@/lib/auth/viewer"
import { countUnreadInbox } from "@/lib/notifications/repository"

export default async function WorkspaceLayout({
  children,
}: {
  children: ReactNode
}) {
  const { viewer } = await readViewer()
  if (!viewer) return children

  const { id, name, role } = viewer
  const unread = await countUnreadInbox(id)
  return (
    <WorkspaceShell
      account={{ name, role }}
      unread={unread}
      languageSwitcher={<LanguageSwitcher compact />}
    >
      {children}
    </WorkspaceShell>
  )
}
