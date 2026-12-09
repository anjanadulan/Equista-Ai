import { Feedback } from "@/components/workspace/ui"
import { getTranslator } from "@/lib/i18n/server"
import "./workspace/workspace.css"

export default async function NotFound() {
  const { t } = await getTranslator()
  return (
    <main className="eq-theme eq-centered">
      <Feedback
        title={t("errors.pageNotFound")}
        detail={t("errors.checkPageAddress")}
        href="/"
        linkLabel={t("errors.backToCampusLostAndFound")}
      />
    </main>
  )
}
