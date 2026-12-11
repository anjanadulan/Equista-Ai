import Link from "next/link"
import { ClipboardTextIcon, HandHeartIcon, MagnifyingGlassIcon } from "@phosphor-icons/react/ssr"
import { getTranslator } from "@/lib/i18n/server"
import { ActionLink, PastelCard } from "@/components/workspace/ui"
import { CampusBackpackArt } from "@/components/workspace/public-art"
import { PublicBrand } from "@/components/workspace/public-shell"
import { LanguageSwitcher } from "@/components/language-switcher"

export async function LandingHeader() {
  const { t } = await getTranslator()
  return (
    <header className="eq-public-top">
      <PublicBrand label={t("auth.equistaaiHome")} />
      <LanguageSwitcher compact />
    </header>
  )
}

export async function LandingHero() {
  const { t } = await getTranslator()
  return (
    <section className="eq-public-hero" aria-labelledby="landing-title">
      <div className="eq-public-hero-copy">
        <h1 id="landing-title">{t("home.heroHeadline")}</h1>
        <p>{t("home.heroLine")}</p>
        <nav className="eq-public-actions" aria-label={t("home.campusWorkspace")}>
          <ActionLink href="/workspace/sign-in" className="eq-public-pill-navy">
            {t("home.getStarted")}
          </ActionLink>
          <ActionLink href="/workspace/search" variant="secondary" className="eq-public-pill-white">
            {t("home.searchCampusItems")}
          </ActionLink>
        </nav>
      </div>
      <CampusBackpackArt className="eq-public-hero-art" />
    </section>
  )
}

export async function LandingFeatures() {
  const { t } = await getTranslator()
  const features = [
    {
      tone: "lavender" as const,
      icon: <MagnifyingGlassIcon size={26} weight="duotone" aria-hidden />,
      title: t("home.featureSearchTitle"),
      text: t("home.featureSearchText"),
    },
    {
      tone: "orange" as const,
      icon: <ClipboardTextIcon size={26} weight="duotone" aria-hidden />,
      title: t("home.featureReportTitle"),
      text: t("home.featureReportText"),
    },
    {
      tone: "pink" as const,
      icon: <HandHeartIcon size={26} weight="duotone" aria-hidden />,
      title: t("home.featureReturnTitle"),
      text: t("home.featureReturnText"),
    },
  ]
  return (
    <section className="eq-public-features" aria-label={t("home.featuresLabel")}>
      <ul className="eq-public-feature-grid">
        {features.map(({ tone, icon, title, text }) => (
          <li key={tone}>
            <PastelCard tone={tone} className="eq-public-feature">
              <span className="eq-public-feature-icon">{icon}</span>
              <h2>{title}</h2>
              <p>{text}</p>
            </PastelCard>
          </li>
        ))}
      </ul>
    </section>
  )
}

export async function LandingFooter() {
  const { t } = await getTranslator()
  return (
    <footer className="eq-public-footer">
      <div className="eq-public-footer-brand">
        <PublicBrand label={t("auth.equistaaiHome")} />
        <p>{t("home.footerTagline")}</p>
      </div>
      <nav aria-label={t("home.campusWorkspace")}>
        <Link href="/workspace">{t("home.openMyWorkspace")}</Link>
        <Link href="/workspace/register">{t("home.createACampusAccount")}</Link>
        <Link href="/account">{t("home.myAccount")}</Link>
      </nav>
    </footer>
  )
}
