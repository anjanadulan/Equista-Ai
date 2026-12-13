import { titled } from "@/lib/i18n/server"
import { AccountForm } from "@/components/auth/account-form"
import { AuthShell } from "@/components/workspace/public-shell"
import { workspaceReturnTo } from "@/lib/auth/policy"
import "../public-pages.css"

export const generateMetadata = titled("auth.createYourAccount")

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ next?: string | string[] }>
}) {
  const { next } = await searchParams
  return (
    <AuthShell>
      <AccountForm initialMode="register" next={workspaceReturnTo(next)} />
    </AuthShell>
  )
}
