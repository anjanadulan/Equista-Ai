import { getTranslator } from "@/lib/i18n/server"
import type { Metadata } from "next"
import { CloudSlashIcon } from "@phosphor-icons/react/ssr"
import { SystemCard } from "@/components/workspace/system-card"
import { ReloadButton } from "./reload-button"
import "../workspace/workspace.css"
import "../workspace/public-pages.css"

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getTranslator()
  return {
    title: { absolute: t("errors.offlineEquistaai") },
  }
}

export default async function OfflinePage() {
  const { t } = await getTranslator()
  return (
    <SystemCard
      tone="mint"
      icon={<CloudSlashIcon size={48} weight="duotone" aria-hidden />}
      title={t("errors.youAreOffline")}
      detail={t("errors.equistaaiNeedsAConnectionToShowReports")}
      actions={<ReloadButton>{t("errors.tryAgain")}</ReloadButton>}
    />
  )
}
