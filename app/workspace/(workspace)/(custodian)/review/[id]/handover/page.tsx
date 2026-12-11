import { DeskHandoverScreen } from "@/components/workspace/desk-handover-screen"
import { requireViewer } from "@/lib/auth/viewer"

export default async function Page({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  const { id } = await params
  const back = "/workspace/review/" + encodeURIComponent(id)
  const viewer = await requireViewer(back + "/handover", "Custodian")
  return <DeskHandoverScreen actor={viewer.id} id={id} />
}
