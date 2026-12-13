"use client"

import Image from "next/image"
import { useState } from "react"

import { useTranslator } from "@/lib/i18n/client"
import type { OwnedReport } from "@/lib/reports/model"
import { Action } from "./ui"

export function PrivatePhoto({
  report,
  small = false,
}: {
  report: OwnedReport
  small?: boolean
}) {
  const translator = useTranslator()
  const { t } = translator
  const [attempt, setAttempt] = useState(0)
  const [failed, setFailed] = useState(false)
  const src =
    "/api/reports/" +
    report.id +
    "/photo?revision=" +
    report.revision +
    "&attempt=" +
    attempt

  if (failed) {
    return (
      <div className="eq-photo-preview">
        <span role="status">{t("reports.couldnTLoadThePrivatePhoto")}</span>
        <Action
          variant="plain"
          onClick={() => {
            setFailed(false)
            setAttempt(attempt + 1)
          }}
        >
          {t("reports.retryPhoto")}
        </Action>
      </div>
    )
  }
  return (
    <Image
      src={src}
      alt={t("reports.privateReportPhoto")}
      width={small ? 96 : 320}
      height={small ? 74 : 240}
      className={small ? undefined : "eq-private-image"}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      unoptimized
    />
  )
}
