"use client"

import { Action, ActionLink } from "@/components/workspace/ui"
import { SystemCard } from "@/components/workspace/system-card"
import { useTranslator } from "@/lib/i18n/client"
import { WarningCircleIcon } from "@phosphor-icons/react"
import "./workspace/workspace.css"
import "./workspace/public-pages.css"

export default function AppError({ retry }: { retry: () => void }) {
  const { t } = useTranslator()
  return (
    <SystemCard
      tone="pink"
      role="alert"
      icon={<WarningCircleIcon size={48} weight="duotone" aria-hidden />}
      title={t("errors.pageUnavailable")}
      detail={t("errors.tryLoadingThePageAgainInA")}
      actions={
        <>
          <Action onClick={retry}>{t("errors.tryAgain")}</Action>
          <ActionLink href="/" variant="secondary">
            {t("errors.backToCampusLostAndFound")}
          </ActionLink>
        </>
      }
    />
  )
}
