import type { ReactNode } from "react"
import type { PastelTone } from "@/components/workspace/ui"

// One centred white card on the lavender canvas, used by the system pages.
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
    <main className="eq-theme eq-public eq-public-system">
      <section className="eq-public-system-card" role={role}>
        <span className={`eq-public-system-badge eq-pastel-${tone}`} aria-hidden>
          {icon}
        </span>
        <h1>{title}</h1>
        {detail && <p>{detail}</p>}
        {actions && <div className="eq-public-system-actions">{actions}</div>}
      </section>
    </main>
  )
}
