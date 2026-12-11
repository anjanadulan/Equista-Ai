import { redirect } from "next/navigation"
import { signInFor, workspaceReturnTo } from "@/lib/auth/policy"

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ next?: string | string[] }>
}) {
  const { next } = await searchParams
  redirect(signInFor(workspaceReturnTo(next)))
}
