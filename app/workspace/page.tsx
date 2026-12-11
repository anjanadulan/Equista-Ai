import { redirect } from "next/navigation"
import { requireViewer } from "@/lib/auth/viewer"

export default async function Page() {
  await requireViewer("/workspace/dashboard")
  redirect("/workspace/dashboard")
}
