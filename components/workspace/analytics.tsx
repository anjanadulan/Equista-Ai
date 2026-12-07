import { getTranslator } from "@/lib/i18n/server"
import Link from "next/link"
import { DownloadSimpleIcon } from "@phosphor-icons/react/dist/ssr"
import {
  SMALL_CELL_LABEL,
  type AnalyticsSummary,
  type Cell,
} from "@/lib/analytics/model"
import { ANALYTICS_TIME_ZONE, rangeQuery, type AnalyticsRange } from "@/lib/analytics/range"
import { PrintReportButton } from "./analytics-print"
import { CategoryBars, FunnelChart, TrendChart, ZoneHeatGrid } from "./charts"
import { PageHeading, Panel } from "./ui"
import "./analytics.css"

const presets = [
  { value: "30d", label: "analytics.last30Days" as const },
  { value: "semester", label: "analytics.thisSemester" as const },
  { value: "all", label: "analytics.allTime" as const },
  { value: "custom", label: "analytics.customDates" as const },
] as const

function Tile({ value, label, detail, tone }: { value: string; label: string; detail: string; tone: string }) {
  return (
    <div className={"eq-stat tone-" + tone}>
      <span>
        <strong>{value}</strong>
        <small>{label}</small>
        <small className="eq-analytics-tile-detail">{detail}</small>
      </span>
    </div>
  )
}

export async function AnalyticsScreen({
  summary,
  range,
}: {
  summary: AnalyticsSummary
  range: AnalyticsRange
}) {
  const { t, date, number } = await getTranslator()
  const formatCell = (cell: Cell) => cell === null ? SMALL_CELL_LABEL : number(cell)
  const formatPercent = (ratio: number | null) => ratio === null
    ? t("analytics.notAvailable")
    : number(ratio, { style: "percent" })
  const formatHours = (hours: number | null) => hours === null
    ? t("analytics.notAvailable")
    : t(hours < 48 ? "analytics.hours" : "analytics.days", {
        number: number(hours < 48 ? hours : hours / 24, { maximumFractionDigits: 1 }),
      })
  const formatDay = (day: string) => date(day + "T00:00:00Z", { dateStyle: "medium", timeZone: "UTC" })
  const { totals, matching, open, funnel } = summary
  const exportHref = `/api/admin/analytics/export?${rangeQuery(range)}`
  const shareCell =
    matching.returnsAfterSuggestion === null ? SMALL_CELL_LABEL : formatPercent(matching.share)

  return (
    <>
      <PageHeading
        title={t("analytics.analytics")}
        detail={t("analytics.campusActivityInAggregateReportsReturnsClaims")}
        action={
          <div className="eq-analytics-actions">
            <a className="eq-action eq-action-secondary" href={exportHref}>
              <DownloadSimpleIcon size={17} aria-hidden />
              {t("analytics.downloadCsv")}
            </a>
            <PrintReportButton />
          </div>
        }
      />

      <form className="eq-analytics-range" method="get" action="/workspace/admin/analytics">
        <div className="eq-analytics-field">
          <label htmlFor="analytics-range">{t("analytics.dateRange")}</label>
          <select id="analytics-range" name="range" defaultValue={range.preset}>
            {presets.map((preset) => (
              <option key={preset.value} value={preset.value}>
                {t(preset.label)}
              </option>
            ))}
          </select>
        </div>
        <div className="eq-analytics-field">
          <label htmlFor="analytics-from">{t("analytics.fromCustomOnly")}</label>
          <input id="analytics-from" name="from" type="date" defaultValue={range.from} />
        </div>
        <div className="eq-analytics-field">
          <label htmlFor="analytics-to">{t("analytics.toCustomOnly")}</label>
          <input id="analytics-to" name="to" type="date" defaultValue={range.to} />
        </div>
        <button className="eq-action eq-action-primary" type="submit">
          {t("analytics.showReport")}
        </button>
        <p className="eq-helper eq-analytics-range-note">
          {t("analytics.rangeGeneration", {
            range: t(presets.find((preset) => preset.value === range.preset)?.label ?? "analytics.customDates"),
            from: formatDay(range.from),
            to: formatDay(range.to),
            zone: ANALYTICS_TIME_ZONE,
            date: date(summary.generatedAt, { dateStyle: "medium", timeStyle: "short" }),
          })}
        </p>
      </form>

      <section className="eq-stat-grid eq-analytics-kpis" aria-label={t("analytics.headlineNumbers")}>
        <Tile value={formatCell(totals.reports)} label={t("analytics.reportsCreated")} detail={t("analytics.lostLostFoundFound", { lost: totals.lost, found: totals.found })} tone="yellow" />
        <Tile value={formatCell(totals.lost)} label={t("analytics.lostReports")} detail={t("analytics.createdInRange")} tone="pink" />
        <Tile value={formatCell(totals.found)} label={t("analytics.foundReports")} detail={t("analytics.createdInRange")} tone="blue" />
        <Tile
          value={formatCell(totals.returned)}
          label={t("analytics.returned")}
          detail={t("analytics.returnRateValue1", { value1: formatPercent(totals.returnRate) })}
          tone="green"
        />
        <Tile
          value={formatHours(totals.medianHours)}
          label={t("analytics.medianToReturn")}
          detail={totals.medianHours === null ? t("analytics.needsThreeReturns") : t("analytics.foundReportToHandover")}
          tone="yellow"
        />
        <Tile
          value={formatHours(totals.p90Hours)}
          label={t("analytics.90thPercentile")}
          detail={totals.p90Hours === null ? t("analytics.needsThreeReturns") : t("analytics.slowestTenth")}
          tone="pink"
        />
      </section>

      <div className="eq-analytics-grid">
        <Panel className="eq-analytics-panel">
          <TrendChart rows={summary.trend} />
        </Panel>
        <Panel className="eq-analytics-panel">
          <CategoryBars rows={summary.categories} />
        </Panel>
        <Panel className="eq-analytics-panel">
          <ZoneHeatGrid zones={summary.zones} />
        </Panel>
        <Panel className="eq-analytics-panel">
          <FunnelChart funnel={funnel} />
          <dl className="eq-analytics-dl">
            <dt>{t("analytics.rejected")}</dt>
            <dd>{formatCell(funnel.rejected)}</dd>
            <dt>{t("analytics.withdrawn")}</dt>
            <dd>{formatCell(funnel.withdrawn)}</dd>
          </dl>
        </Panel>
        <Panel className="eq-analytics-panel">
          <h2 className="eq-analytics-heading">{t("analytics.matching")}</h2>
          <dl className="eq-analytics-dl">
            <dt>{t("analytics.suggestionsPublished")}</dt>
            <dd>{formatCell(matching.suggestions)}</dd>
            <dt>{t("analytics.returnsInRange")}</dt>
            <dd>{formatCell(matching.returns)}</dd>
            <dt>{t("analytics.returnsAfterASuggestion")}</dt>
            <dd>{formatCell(matching.returnsAfterSuggestion)}</dd>
            <dt>{t("analytics.shareOfReturns")}</dt>
            <dd>{shareCell}</dd>
          </dl>
          <p className="eq-helper">
            {t("analytics.aReturnCountsAsAfterASuggestion")}
          </p>
        </Panel>
        <Panel className="eq-analytics-panel">
          <h2 className="eq-analytics-heading">{t("analytics.openForOver30Days")}</h2>
          <dl className="eq-analytics-dl">
            <dt>{t("analytics.lostReports")}</dt>
            <dd>{formatCell(open.lostOver30Days)}</dd>
            <dt>{t("analytics.foundReports")}</dt>
            <dd>{formatCell(open.foundOver30Days)}</dd>
            <dt>{t("analytics.pendingClaims")}</dt>
            <dd>{formatCell(open.pendingClaimsOver30Days)}</dd>
          </dl>
          <p className="eq-helper">{t("analytics.snapshotAsOfNowThisDoesNot")}</p>
        </Panel>
      </div>

      <p className="eq-helper eq-analytics-footnote">
        {t("analytics.definitionsAndThePrivacyRuleAreIn")}{" "} <code>docs/analytics.md</code>.{" "}
        <Link href="/workspace/dashboard">{t("analytics.backToDashboard")}</Link>
      </p>
    </>
  )
}
