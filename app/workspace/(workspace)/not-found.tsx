import { getTranslator } from "@/lib/i18n/server"
import { ActionLink, EmptyState } from "@/components/workspace/ui"

export default async function NotFound() {
  const { t } = await getTranslator()
  return (
    <EmptyState
      title={t("common.itemUnavailable")}
      detail={t("common.checkTheLinkOrReturnToYour")}
      action={<ActionLink href="/workspace/dashboard">{t("common.backToDashboard")}</ActionLink>}
    />
  )
}
