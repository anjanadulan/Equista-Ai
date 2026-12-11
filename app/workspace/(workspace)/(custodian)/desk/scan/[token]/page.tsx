import type { Metadata } from "next"
import { notFound } from "next/navigation"
import { DeskHandoverScreen } from "@/components/workspace/desk-handover-screen"
import { requireViewer } from "@/lib/auth/viewer"
import { resolveHandoverScan } from "@/lib/desk/codes"

export const metadata: Metadata = { referrer: "no-referrer" }

export default async function Page({ params }: { params: Promise<{ token: string }> }) {
  // Keep the bearer token out of the sign-in redirect.
  const viewer = await requireViewer("/workspace/desk", "Custodian")
  const { token } = await params
  const target = await resolveHandoverScan(viewer.id, token)
  if (!target) notFound()
  return <DeskHandoverScreen actor={viewer.id} id={target.id} initialPin={target.pin} />
}
