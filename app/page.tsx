import { getTranslator } from "@/lib/i18n/server"
import type { Metadata } from "next"
import {
  LandingFeatures,
  LandingFooter,
  LandingHeader,
  LandingHero,
} from "@/components/workspace/landing"
import "./workspace/workspace.css"
import "./workspace/public-pages.css"

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getTranslator()
  return {
    title: t("home.equistaaiCampusLostAndFound"),
    description: t("home.reportLostOrFoundItemsAtNibm"),
  }
}

export default function Page() {
  return (
    <div className="eq-theme eq-public">
      <main className="eq-public-page">
        <LandingHeader />
        <LandingHero />
        <LandingFeatures />
        <LandingFooter />
      </main>
    </div>
  )
}
