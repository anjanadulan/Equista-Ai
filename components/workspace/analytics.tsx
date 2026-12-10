import { getTranslator } from "@/lib/i18n/server"
import Link from "next/link"
import { SearchChoice } from "@/components/ui/choice-field"
import { Input } from "@/components/ui/text-controls"
import { ArchiveIcon, DownloadSimpleIcon, HandshakeIcon, MagnifyingGlassIcon, StackIcon, TimerIcon } from "@phosphor-icons/react/dist/ssr"
import {
  SMALL_CELL_LABEL,
  type AnalyticsSummary,
  type Cell,
} from "@/lib/analytics/model"
import { ANALYTICS_TIME_ZONE, rangeQuery, type AnalyticsRange } from "@/lib/analytics/range"
import { PrintReportButton } from "./analytics-print"
import { CategoryBars, FunnelChart, TrendChart, ZoneHeatGrid } from "./charts"
import { Action, PageHeading, Panel, StatCard } from "./ui"
import "./analytics.css"

const presets = [
  { value: "30d", label: "analytics.last30Days" as const },
  { value: "semester", label: "analytics.thisSemester" as const },
  { value: "all", label: "analytics.allTime" as const },
  { value: "custom", label: "analytics.customDates" as const },
] as const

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
    <div className="eq-analytics">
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

      <form className="eq-analytics-range eq-filter-toolbar" method="get" action="/workspace/admin/analytics">
        <div className="eq-field">
          <label htmlFor="analytics-range">{t("analytics.dateRange")}</label>
          <SearchChoice id="analytics-range" name="range" defaultValue={range.preset}
            options={presets.map(({ value, label }) => ({ value, label: t(label) }))} />
        </div>
        <div className="eq-field">
          <label htmlFor="analytics-from">{t("analytics.fromCustomOnly")}</label>
          <Input id="analytics-from" name="from" type="date" defaultValue={range.from} />
        </div>
        <div className="eq-field">
          <label htmlFor="analytics-to">{t("analytics.toCustomOnly")}</label>
          <Input id="analytics-to" name="to" type="date" defaultValue={range.to} />
        </div>
        <Action type="submit">
          {t("analytics.showReport")}
        </Action>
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

      <section className="eq-analytics-kpis" aria-label={t("analytics.headlineNumbers")}>
        <StatCard value={formatCell(totals.reports)} label={t("analytics.reportsCreated")} caption={t("analytics.lostLostFoundFound", { lost: number(totals.lost), found: number(totals.found) })} tone="lavender" icon={<StackIcon size={22} weight="duotone" />} />
        <StatCard value={formatCell(totals.lost)} label={t("analytics.lostReports")} caption={t("analytics.createdInRange")} tone="orange" icon={<MagnifyingGlassIcon size={22} weight="duotone" />} />
        <StatCard value={formatCell(totals.found)} label={t("analytics.foundReports")} caption={t("analytics.createdInRange")} tone="pink" icon={<ArchiveIcon size={22} weight="duotone" />} />
        <StatCard
          value={formatCell(totals.returned)}
          label={t("analytics.returned")}
          caption={t("analytics.returnRateValue1", { value1: formatPercent(totals.returnRate) })}
          tone="mint"
          icon={<HandshakeIcon size={22} weight="duotone" />}
        />
      </section>
      <Panel className="eq-analytics-timing">
        <dl>
          <div>
            <dt><TimerIcon size={18} weight="duotone" aria-hidden />{t("analytics.medianToReturn")}</dt>
            <dd>{formatHours(totals.medianHours)}</dd>
            <dd className="eq-helper">{totals.medianHours === null ? t("analytics.needsThreeReturns") : t("analytics.foundReportToHandover")}</dd>
          </div>
          <div>
            <dt><TimerIcon size={18} weight="duotone" aria-hidden />{t("analytics.90thPercentile")}</dt>
            <dd>{formatHours(totals.p90Hours)}</dd>
            <dd className="eq-helper">{totals.p90Hours === null ? t("analytics.needsThreeReturns") : t("analytics.slowestTenth")}</dd>
          </div>
        </dl>
      </Panel>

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
    </div>
  )
}
