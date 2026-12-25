import Image from "next/image"
import Link from "next/link"
import {
  ChatCircleDotsIcon,
  CheckCircleIcon,
  EyeIcon,
  LockSimpleIcon,
  MapPinIcon,
  SealCheckIcon,
  ShieldCheckIcon,
  XCircleIcon,
} from "@phosphor-icons/react/ssr"
import { getTranslator } from "@/lib/i18n/server"
import { StartCards, StepExplainer } from "@/components/workspace/dashboard-layout"
import { firstSteps } from "@/components/workspace/reporter-dashboard"
import { ActionLink } from "@/components/workspace/ui"
import { PublicBrand } from "@/components/workspace/public-shell"
import { LanguageSwitcher } from "@/components/language-switcher"
import { ThemeToggle } from "@/components/theme-provider"
import { readViewer } from "@/lib/auth/viewer"

/** The landing page renders for everyone; a signed-in visitor gets links into their workspace. */
async function signedIn() {
  const session = await readViewer().catch(() => null)
  return Boolean(session?.viewer)
}

export async function LandingHeader() {
  const [{ t }, member] = await Promise.all([getTranslator(), signedIn()])
  return (
    <header className="eq-public-top">
      <PublicBrand label={t("auth.equistaaiHome")} />
      <div className="eq-public-top-actions">
        <LanguageSwitcher compact />
        <ThemeToggle />
        <span className="eq-public-top-sign">
          <ActionLink href={member ? "/workspace" : "/workspace/sign-in"} variant="secondary">
            {member ? t("home.openMyWorkspace") : t("auth.signIn")}
          </ActionLink>
        </span>
      </div>
    </header>
  )
}

export async function LandingHero() {
  const [{ t }, member] = await Promise.all([getTranslator(), signedIn()])
  return (
    <section className="eq-public-hero" aria-labelledby="landing-title">
      <div className="eq-public-hero-copy">
        <p className="eq-public-kicker">
          <MapPinIcon size={17} weight="fill" aria-hidden />
          {t("home.kicker")}
        </p>
        <h1 id="landing-title">{t("home.heroHeadline")}</h1>
        <p>{t("home.heroLine")}</p>
        <nav className="eq-public-actions" aria-label={t("home.campusWorkspace")}>
          {member ? (
            <>
              <ActionLink href="/workspace">{t("home.openMyWorkspace")}</ActionLink>
              <ActionLink href="/workspace/search" variant="secondary">
                {t("home.searchCampusItems")}
              </ActionLink>
            </>
          ) : (
            <>
              <ActionLink href="/workspace/register">{t("home.getStarted")}</ActionLink>
              <ActionLink href="/workspace/sign-in" variant="secondary">
                {t("auth.signIn")}
              </ActionLink>
            </>
          )}
        </nav>
      </div>
      <div className="eq-demo-item">
        <Image src="/art/bottle.webp" alt="" width={300} height={300} loading="eager" unoptimized />
        <div>
          <span className="eq-tag">{t("home.demoLabel")}</span>
          <strong>{t("home.demoItem")}</strong>
          <span>{t("home.demoPlace")}</span>
          <span className="eq-demo-lock">
            <LockSimpleIcon size={18} weight="fill" aria-hidden />
            {t("home.demoHidden")}
          </span>
        </div>
      </div>
    </section>
  )
}

/** Shows the idea with the invented item of the hero. */
export async function LandingDemo() {
  const { t } = await getTranslator()
  return (
    <figure className="eq-demo">
      <figcaption>
        <strong>{t("home.demoQuestion")}</strong>
        <span>{t("home.demoStaff")}</span>
      </figcaption>
      <ul>
        <li className="eq-pastel-pink">
          <small><EyeIcon size={20} aria-hidden />{t("home.demoOther")}</small>
          <strong>{t("home.demoOtherAnswer")}</strong>
          <span><XCircleIcon size={22} weight="fill" aria-hidden />{t("home.demoOtherResult")}</span>
        </li>
        <li className="eq-pastel-mint">
          <small><SealCheckIcon size={20} aria-hidden />{t("home.demoOwner")}</small>
          <strong>{t("home.demoOwnerAnswer")}</strong>
          <span><CheckCircleIcon size={22} weight="fill" aria-hidden />{t("home.demoOwnerResult")}</span>
        </li>
      </ul>
    </figure>
  )
}

export async function LandingSteps() {
  const { t } = await getTranslator()
  return <StepExplainer title={t("home.howTitle")} steps={firstSteps(t)} />
}

export async function LandingCompare() {
  const { t } = await getTranslator()
  return (
    <section className="eq-public-why" aria-labelledby="landing-why">
      <h2 id="landing-why" className="eq-public-title">{t("home.whyTitle")}</h2>
      <div className="eq-public-compare">
        <div>
          <h3><ChatCircleDotsIcon size={26} weight="duotone" aria-hidden />{t("home.chatTitle")}</h3>
          <ul>
            {(["home.chat1", "home.chat2", "home.chat3"] as const).map((key) => (
              <li key={key}><XCircleIcon size={22} weight="fill" aria-hidden />{t(key)}</li>
            ))}
          </ul>
        </div>
        <div>
          <h3><ShieldCheckIcon size={26} weight="duotone" aria-hidden />{t("home.oursTitle")}</h3>
          <ul>
            {(["home.ours1", "home.ours2", "home.ours3"] as const).map((key) => (
              <li key={key}><CheckCircleIcon size={22} weight="fill" aria-hidden />{t(key)}</li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  )
}

export async function LandingStart() {
  const { t } = await getTranslator()
  return (
    <section className="eq-public-start" aria-labelledby="landing-start">
      <h2 id="landing-start" className="eq-public-title">{t("home.startTitle")}</h2>
      <StartCards t={t} heading="h3" />
    </section>
  )
}

export async function LandingFooter() {
  const [{ t }, member] = await Promise.all([getTranslator(), signedIn()])
  return (
    <footer className="eq-public-footer">
      <div className="eq-public-footer-brand">
        <PublicBrand label={t("auth.equistaaiHome")} />
        <p>{t("home.footerTagline")}</p>
      </div>
      <nav aria-label={t("home.campusWorkspace")}>
        {member ? (
          <>
            <Link href="/workspace">{t("home.openMyWorkspace")}</Link>
            <Link href="/account">{t("home.myAccount")}</Link>
          </>
        ) : (
          <>
            <Link href="/workspace/sign-in">{t("auth.signIn")}</Link>
            <Link href="/workspace/register">{t("home.createACampusAccount")}</Link>
          </>
        )}
      </nav>
    </footer>
  )
}
