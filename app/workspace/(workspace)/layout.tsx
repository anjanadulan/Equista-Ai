import type { ReactNode } from "react"
import { WorkspaceShell } from "@/components/workspace/shell"
import { readViewer } from "@/lib/auth/viewer"
import {
  countUnreadInbox,
  hasNotifications,
} from "@/lib/notifications/repository"

export default async function WorkspaceLayout({
  children,
}: {
  children: ReactNode
}) {
  const { viewer } = await readViewer()
  if (!viewer) return children

  const { id, name, role } = viewer
  const [unread, showInbox] = await Promise.all([
    countUnreadInbox(id, role === "Reporter"),
    role === "Administrator" ? hasNotifications(id) : true,
  ])
  return (
    <WorkspaceShell
      account={{ name, role }}
      unread={unread}
      showInbox={showInbox}
    >
      {children}
    </WorkspaceShell>
  )
}
