"use client"

import { Feedback } from "@/components/workspace/ui"
import { useTranslator } from "@/lib/i18n/client"
import "./workspace/workspace.css"

export default function AppError({ retry }: { retry: () => void }) {
  const { t } = useTranslator()
  return (
    <main className="eq-theme eq-centered">
      <Feedback
        tone="error"
        title={t("errors.pageUnavailable")}
        detail={t("errors.tryLoadingThePageAgainInA")}
        action={{ label: t("errors.tryAgain"), onClick: retry }}
        href="/"
        linkLabel={t("errors.backToCampusLostAndFound")}
      />
    </main>
  )
}
