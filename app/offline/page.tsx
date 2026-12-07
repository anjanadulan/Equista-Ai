import type { Metadata } from "next"
import Link from "next/link"

export const metadata: Metadata = {
  title: "Offline | EquistaAI",
}

export default function OfflinePage() {
  return (
    <main className="eq-auth">
      <div className="eq-auth-content">
        <h1>You are offline</h1>
        <p>
          EquistaAI needs a connection to show reports, claims and your inbox. Your
          information is not stored on this device. Reconnect, then try again.
        </p>
        <div className="eq-auth-links">
          <Link href="/workspace" className="eq-action eq-action-primary">
            Try again
          </Link>
        </div>
      </div>
    </main>
  )
}
