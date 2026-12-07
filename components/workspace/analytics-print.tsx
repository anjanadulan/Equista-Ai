"use client"

import { useTranslator } from "@/lib/i18n/client"
import { PrinterIcon } from "@phosphor-icons/react"

// The browser's print dialog can save the report as PDF. Print styles live in analytics.css.
export function PrintReportButton() {
  const { t } = useTranslator()
  return (
    <button
      className="eq-action eq-action-secondary"
      type="button"
      onClick={() => window.print()}
    >
      <PrinterIcon size={17} aria-hidden />
      {t("analytics.printReport")}
    </button>
  )
}
