import { getTranslator } from "@/lib/i18n/server"
import { ActionLink } from "@/components/workspace/ui"
import { SystemCard } from "@/components/workspace/system-card"
import { CompassIcon } from "@phosphor-icons/react/ssr"
import "./workspace/workspace.css"
import "./workspace/public-pages.css"

export default async function NotFound() {
  const { t } = await getTranslator()
  return (
    <SystemCard
      tone="orange"
      icon={<CompassIcon size={48} weight="duotone" aria-hidden />}
      title={t("errors.pageNotFound")}
      detail={t("errors.checkPageAddress")}
      actions={
        <ActionLink href="/">{t("errors.backToCampusLostAndFound")}</ActionLink>
      }
    />
  )
}
