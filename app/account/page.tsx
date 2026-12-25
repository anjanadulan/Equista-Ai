import { cookies } from "next/headers"
import { CaretDownIcon, CheckCircleIcon, DownloadSimpleIcon } from "@phosphor-icons/react/dist/ssr"
import type { ReactNode } from "react"
import { readReviewCounts } from "@/app/workspace/(workspace)/dashboard/data"
import { ProfileForm } from "@/components/auth/profile-form"
import { SignOutButton } from "@/components/auth/sign-out-button"
import { LanguageSwitcher } from "@/components/language-switcher"
import { PushNotificationToggle } from "@/components/pwa/push-toggle"
import { WorkspaceShell } from "@/components/workspace/shell"
import work from "@/components/workspace/work.module.css"
import { requireViewer } from "@/lib/auth/viewer"
import { displayValue } from "@/lib/i18n/labels"
import { getTranslator, titled } from "@/lib/i18n/server"
import { countUnreadInbox } from "@/lib/notifications/repository"
import { pushConfigFromEnv } from "@/lib/push/config"
import { DeleteAccountForm } from "./delete-account-form"
import styles from "./account.module.css"

export const generateMetadata = titled("nav.myAccount")

export default async function AccountPage() {
  const viewer = await requireViewer("/account")
  const [translator, unread, review, cookieStore] = await Promise.all([
    getTranslator(),
    countUnreadInbox(viewer.id).catch(() => 0),
    viewer.role === "Custodian" ? readReviewCounts(viewer.id).catch(() => null) : null,
    cookies(),
  ])
  const { t, date } = translator
  const memberSince = new Date(viewer.memberSince)
  const initials = viewer.name.trim().split(/\s+/).slice(0, 2)
    .map((part) => Array.from(part)[0]).join("").toLocaleUpperCase(translator.locale)

  return (
    <WorkspaceShell
      account={{ name: viewer.name, role: viewer.role }}
      unread={unread}
      pending={review?.pending}
      listings={review?.listings}
      collapsed={cookieStore.get("equista_sidebar")?.value === "icons"}
      languageSwitcher={<LanguageSwitcher compact />}
      languageChoices={<LanguageSwitcher />}
    >
      <div className={work.page}>
        <header className={styles.hero}>
          <span className={styles.avatar} aria-hidden>{initials}</span>
          <div className={styles.identity}>
            <p>{t("account.yourAccount")}</p>
            <h1>{viewer.name}</h1>
            <p className={styles.verified}><CheckCircleIcon size={18} weight="fill" aria-hidden />{viewer.email}</p>
          </div>
          <dl className={styles.heroFacts}>
            <div><dt>{t("account.role")}</dt><dd>{displayValue(translator, viewer.role)}</dd></div>
            <div>
              <dt>{t("account.memberSince")}</dt>
              <dd><time dateTime={memberSince.toISOString()}>{date(memberSince, { dateStyle: "medium" })}</time></dd>
            </div>
          </dl>
        </header>

        <div>
          <ProfileForm name={viewer.name} />
          <Section id="account-language" title={t("common.language")} detail={t("account.languageDescription")}>
            <div className={styles.language}><LanguageSwitcher /></div>
          </Section>
          {/* The switch in PushNotificationToggle takes its name from this heading. */}
          <Section id="app-notifications-heading" title={t("account.appNotifications")} detail={t("account.notificationDescription")}>
            <PushNotificationToggle available={pushConfigFromEnv(process.env) !== null} />
          </Section>
          <Section id="account-data" title={t("account.dataAndPrivacy")} detail={t("account.exportDescription")}>
            <div className={work.actions}>
              <a href="/api/account/export" className="eq-action eq-action-secondary" download>
                <DownloadSimpleIcon size={18} aria-hidden />{t("account.downloadMyData")}
              </a>
            </div>
          </Section>
          <Section id="account-session" title={t("auth.signOut")} detail={t("account.sessionDescription")}>
            <SignOutButton />
          </Section>
          <details className={work.fold}>
            <summary>
              <span><strong>{t("account.deleteAccount")}</strong><small>{t("account.deleteHint")}</small></span>
              <CaretDownIcon className={work.caret} size={18} aria-hidden />
            </summary>
            <div className={work.foldBody}>
              <p className={work.note}>{t("account.yourProfileWillBeAnonymisedAndYour")}</p>
              <div className={work.actions}><DeleteAccountForm /></div>
            </div>
          </details>
        </div>
      </div>
    </WorkspaceShell>
  )
}

function Section({ id, title, detail, children }: {
  id: string
  title: string
  detail: string
  children: ReactNode
}) {
  return (
    <section className={styles.setting} aria-labelledby={id}>
      <header><h2 id={id}>{title}</h2><p>{detail}</p></header>
      {children}
    </section>
  )
}
