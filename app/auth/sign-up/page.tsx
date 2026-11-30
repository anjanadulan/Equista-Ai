import { redirect } from "next/navigation"
import { workspaceReturnTo } from "@/lib/auth/policy"

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ next?: string | string[] }>
}) {
  const { next } = await searchParams
  redirect(
    "/workspace/register?" + new URLSearchParams({ next: workspaceReturnTo(next) })
  )
}
