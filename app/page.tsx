import type { Metadata } from "next"
import Link from "next/link"
import { AuthLayout } from "@/components/auth/auth-layout"
import { ActionLink } from "@/components/workspace/ui"
import "./workspace/workspace.css"

export const metadata: Metadata = {
  title: "EquistaAI | Campus lost and found",
  description: "Report lost or found items at NIBM, search campus listings, and arrange a verified return.",
}

export default function Page() {
  return (
    <div className="demo-theme">
      <AuthLayout>
        <h1>Campus lost and found</h1>
        <p>
          Missing something at NIBM? Search campus listings, report an item, or
          follow a claim through to its handover.
        </p>
        <nav className="mt-6 flex flex-wrap gap-3" aria-label="Campus workspace">
          <ActionLink href="/workspace/search">Search campus items</ActionLink>
          <ActionLink href="/workspace/reports/new" variant="secondary">Report an item</ActionLink>
        </nav>
        <div className="demo-auth-links">
          <Link href="/workspace">Open my workspace</Link>
          <Link href="/workspace/register">Create a campus account</Link>
          <Link href="/account">My account</Link>
        </div>
      </AuthLayout>
    </div>
  )
}
