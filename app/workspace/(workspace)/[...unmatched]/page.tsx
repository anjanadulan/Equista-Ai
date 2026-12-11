import { requireViewer } from "@/lib/auth/viewer"
import { MissingPage } from "@/components/workspace/shell"

export default async function Page() {
  await requireViewer("/workspace/dashboard")
  return <MissingPage />
}
