import { getTranslator } from "@/lib/i18n/server"
import { Feedback } from "@/components/workspace/ui"

export default async function NotFound() {
  const { t } = await getTranslator()
  return (
    <Feedback
      title={t("common.itemUnavailable")}
      detail={t("common.checkTheLinkOrReturnToYour")}
      href="/workspace/dashboard"
      linkLabel={t("common.backToDashboard")}
    />
  )
}
