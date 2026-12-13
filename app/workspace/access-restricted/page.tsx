import { getTranslator, titled } from "@/lib/i18n/server"
import { SignOutButton } from "@/components/auth/sign-out-button"
import { ActionLink } from "@/components/workspace/ui"
import { SystemCard } from "@/components/workspace/system-card"
import { readViewer } from "@/lib/auth/viewer"
import { LockKeyIcon } from "@phosphor-icons/react/ssr"
import "../public-pages.css"

export const generateMetadata = titled("auth.accessRestricted")

export default async function Page() {
  const { t } = await getTranslator()
  const { status } = await readViewer()
  return (
    <SystemCard
      tone="lavender"
      icon={<LockKeyIcon size={48} weight="duotone" aria-hidden />}
      title={t("auth.accessRestricted")}
      detail={
        status === "eligible"
          ? t("auth.yourAccountRoleCannotOpenThisPage")
          : t("auth.signInWithAVerifiedCampusEmail")
      }
      actions={
        <>
          {status === "eligible" && (
            <ActionLink href="/workspace/dashboard">{t("auth.backToDashboard")}</ActionLink>
          )}
          {status === "signed-out" ? (
            <ActionLink href="/workspace/sign-in">{t("auth.signIn")}</ActionLink>
          ) : (
            <SignOutButton />
          )}
        </>
      }
    />
  )
}
