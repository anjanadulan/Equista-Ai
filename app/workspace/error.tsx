"use client"

import { WarningCircleIcon } from "@phosphor-icons/react"
import { SystemCard } from "@/components/workspace/system-card"
import { Action, ActionLink } from "@/components/workspace/ui"
import { useTranslator } from "@/lib/i18n/client"
import "./public-pages.css"

export default function WorkspaceError({ retry }: { retry: () => void }) {
  const { t } = useTranslator()
  return (
    <SystemCard
      tone="pink"
      role="alert"
      icon={<WarningCircleIcon size={48} weight="duotone" aria-hidden />}
      title={t("errors.theWorkspaceIsTemporarilyUnavailable")}
      detail={t("errors.tryLoadingThePageAgainInA")}
      actions={
        <>
          <Action onClick={retry}>{t("errors.tryAgain")}</Action>
          <ActionLink href="/" variant="secondary">{t("errors.backToCampusLostAndFound")}</ActionLink>
        </>
      }
    />
  )
}
