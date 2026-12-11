import { getTranslator } from "@/lib/i18n/server"
import { AuthLayout } from "@/components/auth/auth-layout"
import { SignOutButton } from "@/components/auth/sign-out-button"
import { ActionLink } from "@/components/workspace/ui"
import { readViewer } from "@/lib/auth/viewer"

export default async function Page() {
  const { t } = await getTranslator()
  const { status } = await readViewer()
  return (
    <AuthLayout>
      <h1>{t("auth.accessRestricted")}</h1>
      <p>
        {status === "eligible"
          ? t("auth.yourAccountRoleCannotOpenThisPage")
          : t("auth.signInWithAVerifiedCampusEmail")}
      </p>
      <div className="eq-auth-links">
        {status === "eligible" && (
          <ActionLink href="/workspace/dashboard">{t("auth.backToDashboard")}</ActionLink>
        )}
        {status === "signed-out" ? (
          <ActionLink href="/workspace/sign-in">{t("auth.signIn")}</ActionLink>
        ) : (
          <SignOutButton />
        )}
      </div>
    </AuthLayout>
  )
}
