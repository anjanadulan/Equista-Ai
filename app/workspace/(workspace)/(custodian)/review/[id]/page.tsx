import { notFound } from "next/navigation"
import { ClaimScreen } from "@/components/workspace/claims"
import { requireViewer } from "@/lib/auth/viewer"
import { getClaimDetail } from "@/lib/claims/repository"

export default async function Page({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  const { id } = await params
  const viewer = await requireViewer(
    "/workspace/review/" + encodeURIComponent(id),
    "Custodian"
  )
  const claim = await getClaimDetail(viewer.id, id, "Custodian")
  if (!claim) notFound()
  return <ClaimScreen claim={claim} staff />
}
