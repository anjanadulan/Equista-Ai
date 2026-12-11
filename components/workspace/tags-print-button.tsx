"use client"

import { useTranslator } from "@/lib/i18n/client"
import { Action } from "./ui"

export function TagPrintButton() {
  const { t } = useTranslator()
  return <Action onClick={() => window.print()}>{t("tags.printSheet")}</Action>
}
