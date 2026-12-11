import { AuthLayout } from "@/components/auth/auth-layout"
import { SignOutButton } from "@/components/auth/sign-out-button"
import { ActionLink } from "@/components/workspace/ui"
import { readViewer } from "@/lib/auth/viewer"

export default async function Page() {
  const { status } = await readViewer()
  return (
    <AuthLayout>
      <h1>Access restricted</h1>
      <p>
        {status === "eligible"
          ? "Your account role cannot open this page."
          : "Sign in with a verified campus email to continue."}
      </p>
      <div className="demo-auth-links">
        {status === "eligible" && (
          <ActionLink href="/workspace/dashboard">Back to dashboard</ActionLink>
        )}
        {status === "signed-out" ? (
          <ActionLink href="/workspace/sign-in">Sign in</ActionLink>
        ) : (
          <SignOutButton />
        )}
      </div>
    </AuthLayout>
  )
}
