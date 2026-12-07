import { displayValue } from "@/lib/i18n/labels"
import { getTranslator } from "@/lib/i18n/server"
import Link from "next/link"

import { AuthLayout } from "@/components/auth/auth-layout"
import { LanguageSwitcher } from "@/components/language-switcher"
import { ProfileForm } from "@/components/auth/profile-form"
import { SignOutButton } from "@/components/auth/sign-out-button"
import { PushNotificationToggle } from "@/components/pwa/push-toggle"
import { pushConfigFromEnv } from "@/lib/push/config"
import { requireViewer } from "@/lib/auth/viewer"
import { DeleteAccountForm } from "./delete-account-form"

export default async function AccountPage() {
  const translator = await getTranslator()
  const { t, date } = translator
  const viewer = await requireViewer("/account")
  const memberSince = new Date(viewer.memberSince)

  return (
    <AuthLayout showLanguage={false}>
      <Link href="/workspace/dashboard" className="eq-back">
        {t("account.workspace")}
      </Link>
      <h1>{t("account.yourAccount")}</h1>
      <dl className="eq-account-details">
        <div>
          <dt>{t("account.campusEmail")}</dt>
          <dd>{viewer.email}</dd>
        </div>
        <div>
          <dt>{t("account.role")}</dt>
          <dd>{displayValue(translator, viewer.role)}</dd>
        </div>
        <div>
          <dt>{t("account.memberSince")}</dt>
          <dd>
            <time dateTime={memberSince.toISOString()}>
              {date(memberSince, { dateStyle: "long" })}
            </time>
          </dd>
        </div>
      </dl>
      <section aria-labelledby="language-heading">
        <h2 id="language-heading">{t("common.language")}</h2>
        <LanguageSwitcher />
      </section>
      <ProfileForm name={viewer.name} />
      <section className="eq-push-section" aria-labelledby="app-notifications-heading">
        <h2 id="app-notifications-heading">{t("account.appNotifications")}</h2>
        <PushNotificationToggle available={pushConfigFromEnv(process.env) !== null} />
      </section>
      <div className="eq-auth-links">
        <a href="/api/account/export" className="eq-action eq-action-secondary" download>
          {t("account.downloadMyData")}
        </a>
        <DeleteAccountForm />
        <SignOutButton />
      </div>
    </AuthLayout>
  )
}
