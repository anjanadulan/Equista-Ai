"use client"

import { PrinterIcon } from "@phosphor-icons/react"

// The browser's print dialog can save the report as PDF. Print styles live in analytics.css.
export function PrintReportButton() {
  return (
    <button
      className="eq-action eq-action-secondary"
      type="button"
      onClick={() => window.print()}
    >
      <PrinterIcon size={17} aria-hidden />
      Print report
    </button>
  )
}
