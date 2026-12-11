"use client"

import { useTranslator } from "@/lib/i18n/client"
import { Feedback } from "@/components/workspace/ui"

export default function WorkspaceError({ retry }: { retry: () => void }) {
  const { t } = useTranslator()
  return (
    <main className="eq-centered">
      <Feedback
        tone="error"
        title={t("errors.theWorkspaceIsTemporarilyUnavailable")}
        detail={t("errors.tryLoadingThePageAgainInA")}
        action={{ label: t("errors.tryAgain"), onClick: retry }}
        href="/"
        linkLabel={t("errors.backToCampusLostAndFound")}
      />
    </main>
  )
}
