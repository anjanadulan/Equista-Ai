"use client"

import { useTranslator } from "@/lib/i18n/client"
import { PrinterIcon } from "@phosphor-icons/react"
import { Action } from "./ui"

// The browser's print dialog can save the report as PDF. Print styles live in analytics.css.
export function PrintReportButton() {
  const { t } = useTranslator()
  return (
    <Action variant="secondary" onClick={() => window.print()}>
      <PrinterIcon size={17} aria-hidden />
      {t("analytics.printReport")}
    </Action>
  )
}
