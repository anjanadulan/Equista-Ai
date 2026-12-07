import { getTranslator } from "@/lib/i18n/server"
import type { Metadata } from "next"
import Link from "next/link"
import { AuthLayout } from "@/components/auth/auth-layout"
import { ActionLink } from "@/components/workspace/ui"
import "./workspace/workspace.css"

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getTranslator()
  return {
    title: t("home.equistaaiCampusLostAndFound"),
    description: t("home.reportLostOrFoundItemsAtNibm"),
  }
}

export default async function Page() {
  const { t } = await getTranslator()
  return (
    <div className="eq-theme">
      <AuthLayout>
        <h1>{t("home.campusLostAndFound")}</h1>
        <p>{t("home.missingSomethingAtNibmSearchCampusListings")}</p>
        <nav
          className="mt-6 flex flex-wrap gap-3"
          aria-label={t("home.campusWorkspace")}
        >
          <ActionLink href="/workspace/search">
            {t("home.searchCampusItems")}
          </ActionLink>
          <ActionLink href="/workspace/reports/new" variant="secondary">
            {t("home.reportAnItem")}
          </ActionLink>
        </nav>
        <div className="eq-auth-links">
          <Link href="/workspace">{t("home.openMyWorkspace")}</Link>
          <Link href="/workspace/register">
            {t("home.createACampusAccount")}
          </Link>
          <Link href="/account">{t("home.myAccount")}</Link>
        </div>
      </AuthLayout>
    </div>
  )
}
