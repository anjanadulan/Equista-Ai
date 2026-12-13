import { titled } from "@/lib/i18n/server"
import { AccountForm } from "@/components/auth/account-form"
import { AuthShell } from "@/components/workspace/public-shell"
import { workspaceReturnTo } from "@/lib/auth/policy"
import "../public-pages.css"

export const generateMetadata = titled("auth.signIn")

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ next?: string | string[] }>
}) {
  const { next } = await searchParams
  return (
    <AuthShell>
      <AccountForm initialMode="sign-in" next={workspaceReturnTo(next)} />
    </AuthShell>
  )
}
