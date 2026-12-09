import { getTranslator } from "@/lib/i18n/server"
import type { Metadata } from "next"
import { ReloadButton } from "./reload-button"
import "../workspace/workspace.css"

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getTranslator()
  return {
    title: t("errors.offlineEquistaai"),
  }
}

export default async function OfflinePage() {
  const { t } = await getTranslator()
  return (
    <main className="eq-theme eq-centered">
      <div className="eq-auth-content">
        <div className="eq-auth-inner">
          <h1>{t("errors.youAreOffline")}</h1>
          <p>{t("errors.equistaaiNeedsAConnectionToShowReports")}</p>
          <div className="eq-auth-links">
            <ReloadButton>{t("errors.tryAgain")}</ReloadButton>
          </div>
        </div>
      </div>
    </main>
  )
}
