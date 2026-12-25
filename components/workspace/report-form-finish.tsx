"use client"

import { ArrowRightIcon, CheckCircleIcon } from "@phosphor-icons/react"
import { useEffect, useRef, useState } from "react"

import { useTranslator } from "@/lib/i18n/client"
import type { Idea } from "@/lib/ownership/ideas"
import type { HiddenDetailsView } from "@/lib/ownership/model"
import { HiddenDetailsEditor } from "./hidden-details"
import { ReportFormFrame } from "./report-form-frame"
import { suggestionsFor } from "./report-form-suggestions"
import { Action, ActionLink, Callout, Timeline } from "./ui"
import styles from "./report-form.module.css"

/** After a found report is saved: offer secret questions, then say what happens next. */
export function FoundReportFinish({ view, ideas, held }: {
  view: HiddenDetailsView
  ideas: Idea[]
  /** Our rules hid the report until staff look at it. */
  held: boolean
}) {
  const { t } = useTranslator()
  const { reportId } = view
  const [done, setDone] = useState(false)
  const [suggestions] = useState(() => suggestionsFor(reportId))
  const heading = useRef<HTMLHeadingElement>(null)
  const ready = view.details.length > 0
  useEffect(() => {
    heading.current?.focus()
  }, [done])

  return (
    <ReportFormFrame
      kind="Found"
      title={t(done ? "reportForm.thanks" : "reportForm.foundTitle")}
      lead={t(done ? "reportForm.thanksText" : "reportForm.foundLead")}
      back={{ href: "/workspace/reports", label: t("reports.myReports") }}
      compact={!done}
      step={done ? 4 : 2}
    >
      {done ? (
        <div className={styles.form}>
          <header className={styles.heading}>
            <h2 ref={heading} tabIndex={-1}>{t("reportForm.nextTitle")}</h2>
          </header>
          {held && <Callout tone="warning" title={t("reports.heldTitle")}>{t("reports.heldText")}</Callout>}
          <Timeline
            label={t("reportForm.nextTitle")}
            entries={[
              { id: "compare", title: t("reportForm.nextCompare"), detail: t("reportForm.nextCompareDetail"), state: "current" },
              { id: "claim", title: t("reportForm.nextClaim"), detail: t("reportForm.nextClaimDetail"), state: "upcoming" },
              { id: "return", title: t("reportForm.nextReturn"), state: "upcoming" },
            ]}
          />
          <div className={styles.footer}>
            <ActionLink href="/workspace/reports/new" variant="plain">{t("reportForm.reportAnother")}</ActionLink>
            <ActionLink href={"/workspace/reports/" + reportId}>
              {t("reportForm.seeReport")} <ArrowRightIcon size={18} weight="bold" aria-hidden />
            </ActionLink>
          </div>
        </div>
      ) : (
        <div className={styles.form}>
          <Callout tone="success" live icon={<CheckCircleIcon size={26} weight="fill" />} title={t(ready ? "reportForm.secretReady" : "reportForm.secretHeading")}>
            {t(ready ? "reportForm.secretReadyText" : "reportForm.secretText")}
          </Callout>
          <HiddenDetailsEditor
            reportId={reportId}
            view={view}
            suggestions={suggestions}
            ideas={ideas}
            onSaved={() => setDone(true)}
          />
          <div className={styles.footer}>
            <Action variant={ready || view.unavailable ? "primary" : "secondary"} onClick={() => setDone(true)}>
              {t(ready || view.unavailable ? "reportForm.continue" : "reportForm.skipSecret")}
              <ArrowRightIcon size={18} aria-hidden />
            </Action>
          </div>
        </div>
      )}
    </ReportFormFrame>
  )
}
