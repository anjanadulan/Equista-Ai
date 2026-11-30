import type { ReactNode } from "react"
import "../workspace/workspace.css"

export default function AccountLayout({ children }: { children: ReactNode }) {
  return <div className="demo-theme">{children}</div>
}
