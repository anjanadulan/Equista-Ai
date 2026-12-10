"use client"

import { useTranslator } from "@/lib/i18n/client"
import { PrinterIcon } from "@phosphor-icons/react"
import { Action } from "./ui"

export function TagPrintButton() {
  const { t } = useTranslator()
  return <Action onClick={() => window.print()}><PrinterIcon size={18} aria-hidden />{t("tags.printSheet")}</Action>
}
