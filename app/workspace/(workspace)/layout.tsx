import type { ReactNode } from "react"
import { WorkspaceShell } from "@/components/workspace/shell"
import { readViewer } from "@/lib/auth/viewer"
import { countUnreadMatchAlerts } from "@/lib/matching/repository"

export default async function WorkspaceLayout({
  children,
}: {
  children: ReactNode
}) {
  const { viewer } = await readViewer()
  if (!viewer) return children

  const { id, name, role } = viewer
  const unread = role === "Reporter" ? await countUnreadMatchAlerts(id) : 0
  return (
    <WorkspaceShell account={{ name, role }} unread={unread}>
      {children}
    </WorkspaceShell>
  )
}
