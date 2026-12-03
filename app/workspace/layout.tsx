import type { Metadata } from "next"
import type { ReactNode } from "react"
import "./workspace.css"

export const metadata: Metadata = {
  title: "EquistaAI · Campus lost & found",
  description: "EquistaAI campus accounts and the lost and found workspace.",
}

export default function WorkspaceThemeLayout({ children }: { children: ReactNode }) {
  return <div className="demo-theme">{children}</div>
}
