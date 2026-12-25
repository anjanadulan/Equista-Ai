import type { ReactNode } from "react"
import type { PastelTone } from "@/components/workspace/ui"

// One full page of colour with large text, used by the system pages.
// Kept free of server-only imports so client error boundaries can render it.
export function SystemCard({
  icon,
  title,
  detail,
  tone = "lavender",
  actions,
  role,
}: {
  icon: ReactNode
  title: string
  detail?: string
  tone?: PastelTone
  actions?: ReactNode
  role?: "alert" | "status"
}) {
  return (
    <main className={`eq-theme eq-public eq-public-system eq-pastel-${tone}`}>
      <section role={role}>
        <h1>{title}</h1>
        {detail && <p>{detail}</p>}
        {actions && <div className="eq-public-system-actions">{actions}</div>}
      </section>
      <span className="eq-public-system-art" aria-hidden>
        {icon}
      </span>
    </main>
  )
}
