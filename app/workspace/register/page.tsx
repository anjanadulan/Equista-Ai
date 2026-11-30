import { AccountForm } from "@/components/auth/account-form"
import { AuthLayout } from "@/components/auth/auth-layout"
import { workspaceReturnTo } from "@/lib/auth/policy"

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ next?: string | string[] }>
}) {
  const { next } = await searchParams
  return (
    <AuthLayout>
      <AccountForm initialMode="register" next={workspaceReturnTo(next)} />
    </AuthLayout>
  )
}
