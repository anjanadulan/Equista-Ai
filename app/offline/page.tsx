import { getTranslator } from "@/lib/i18n/server"
import type { Metadata } from "next"
import Link from "next/link"

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getTranslator()
  return {
    title: t("errors.offlineEquistaai"),
  }
}

export default async function OfflinePage() {
  const { t } = await getTranslator()
  return (
    <main className="eq-auth">
      <div className="eq-auth-content">
        <h1>{t("errors.youAreOffline")}</h1>
        <p>{t("errors.equistaaiNeedsAConnectionToShowReports")}</p>
        <div className="eq-auth-links">
          <Link href="/workspace" className="eq-action eq-action-primary">
            {t("errors.tryAgain")}
          </Link>
        </div>
      </div>
    </main>
  )
}
