import { displayValue } from "@/lib/i18n/labels"
import { getTranslator, titled } from "@/lib/i18n/server"
import { BellIcon, CalendarBlankIcon, CheckCircleIcon, DownloadSimpleIcon, GlobeIcon, ShieldCheckIcon, SignOutIcon, UserCircleIcon } from "@phosphor-icons/react/dist/ssr"

import { LanguageSwitcher } from "@/components/language-switcher"
import { ProfileForm } from "@/components/auth/profile-form"
import { SignOutButton } from "@/components/auth/sign-out-button"
import { PushNotificationToggle } from "@/components/pwa/push-toggle"
import { WorkspaceShell } from "@/components/workspace/shell"
import { countUnreadInbox } from "@/lib/notifications/repository"
import { pushConfigFromEnv } from "@/lib/push/config"
import { requireViewer } from "@/lib/auth/viewer"
import { DeleteAccountForm } from "./delete-account-form"
import styles from "./account.module.css"

export const generateMetadata = titled("nav.myAccount")

export default async function AccountPage() {
  const viewer = await requireViewer("/account")
  const [translator, unread] = await Promise.all([
    getTranslator(),
    countUnreadInbox(viewer.id).catch(() => 0),
  ])
  const { t, date } = translator
  const memberSince = new Date(viewer.memberSince)
  const initials = viewer.name.trim().split(/\s+/).slice(0, 2)
    .map((part) => Array.from(part)[0]).join("").toLocaleUpperCase(translator.locale)

  return (
    <WorkspaceShell account={{ name: viewer.name, role: viewer.role }} unread={unread} languageSwitcher={<LanguageSwitcher compact />}>
      <div className={styles.account}>
        <section className={styles.hero} aria-labelledby="account-title">
          <div className={styles.heroInner}>
            <span className={styles.avatar} aria-hidden>{initials || <UserCircleIcon size={38} />}</span>
            <div className={styles.identity}>
              <h1 id="account-title">{t("account.yourAccount")}</h1>
              <p className={styles.name}>{viewer.name}</p>
              <p className={styles.verified}><CheckCircleIcon size={16} weight="fill" aria-hidden />{t("account.verifiedCampusEmail")}</p>
            </div>
          </div>
          <dl className={styles.heroFacts}>
            <div><dt>{t("account.campusEmail")}</dt><dd>{viewer.email}</dd></div>
            <div>
              <dt>{t("account.role")}</dt>
              <dd><ShieldCheckIcon size={17} weight="duotone" aria-hidden />{displayValue(translator, viewer.role)}</dd>
            </div>
            <div>
              <dt>{t("account.memberSince")}</dt>
              <dd><CalendarBlankIcon size={17} weight="duotone" aria-hidden /><time dateTime={memberSince.toISOString()}>{date(memberSince, { dateStyle: "medium" })}</time></dd>
            </div>
          </dl>
        </section>

        <div className={styles.body}>
          <div className={styles.column}>
            <ProfileForm name={viewer.name} className={styles.card} />
            <section className={styles.card} aria-labelledby="account-data">
              <div className={styles.cardHeading}>
                <span className={styles.icon}><DownloadSimpleIcon size={22} weight="duotone" aria-hidden /></span>
                <div><h2 id="account-data">{t("account.dataAndPrivacy")}</h2><p>{t("account.exportDescription")}</p></div>
              </div>
              <div className={styles.actions}>
                <a href="/api/account/export" className="eq-action eq-action-secondary" download>{t("account.downloadMyData")}</a>
              </div>
              <div className={styles.danger}>
                <h3>{t("account.deleteAccount")}</h3>
                <p>{t("account.yourProfileWillBeAnonymisedAndYour")}</p>
                <div className={styles.actions}><DeleteAccountForm /></div>
              </div>
            </section>
          </div>
          <div className={styles.column}>
            <section className={styles.card} aria-labelledby="account-language">
              <div className={styles.cardHeading}>
                <span className={styles.icon}><GlobeIcon size={22} weight="duotone" aria-hidden /></span>
                <div><h2 id="account-language">{t("common.language")}</h2><p>{t("account.languageDescription")}</p></div>
              </div>
              <div className={styles.language}><LanguageSwitcher /></div>
            </section>
            <section className={styles.card} aria-labelledby="account-notifications">
              <div className={styles.cardHeading}>
                <span className={styles.icon}><BellIcon size={22} weight="duotone" aria-hidden /></span>
                <div><h2 id="account-notifications">{t("account.appNotifications")}</h2><p>{t("account.notificationDescription")}</p></div>
              </div>
              <PushNotificationToggle available={pushConfigFromEnv(process.env) !== null} />
            </section>
            <section className={styles.card} aria-labelledby="account-session">
              <div className={styles.cardHeading}>
                <span className={styles.icon}><SignOutIcon size={22} weight="duotone" aria-hidden /></span>
                <div><h2 id="account-session">{t("account.currentSession")}</h2><p>{t("account.sessionDescription")}</p></div>
              </div>
              <SignOutButton />
            </section>
          </div>
        </div>
      </div>
    </WorkspaceShell>
  )
}
