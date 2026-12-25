import { getTranslator } from "@/lib/i18n/server"
import Link from "next/link"
import { Input } from "@/components/ui/text-controls"
import { CaretDownIcon, DownloadSimpleIcon } from "@phosphor-icons/react/dist/ssr"
import {
  durationParts,
  SMALL_CELL_LABEL,
  type AnalyticsSummary,
  type Cell,
} from "@/lib/analytics/model"
import { rangeQuery, type AnalyticsRange } from "@/lib/analytics/range"
import { PrintReportButton } from "./analytics-print"
import { CategoryBars, FunnelChart, TrendChart, ZoneHeatGrid } from "./charts"
import { Stats } from "./stats"
import { Action, FilterTabs, PageHeading } from "./ui"
import "./analytics.css"
import work from "./work.module.css"

const presets = [
  { value: "30d", label: "analytics.last30Days" as const },
  { value: "semester", label: "analytics.thisSemester" as const },
  { value: "all", label: "analytics.allTime" as const },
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
  const formatHours = (hours: number | null) => {
    if (hours === null) return t("analytics.notAvailable")
    const duration = durationParts(hours)
    return t(`analytics.${duration.unit}`, { number: number(duration.number, { maximumFractionDigits: 1 }) })
  }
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

      <div className="eq-analytics-range">
        <FilterTabs
          label={t("analytics.dateRange")}
          current={range.preset}
          tabs={presets.map(({ value, label }) => ({
            value, href: "/workspace/admin/analytics?range=" + value, label: t(label),
          }))}
        />
        <p className={work.note}>
          {range.preset === "all"
            ? t("analytics.allTimeUntil", { to: formatDay(range.to) })
            : t("analytics.rangeGeneration", { from: formatDay(range.from), to: formatDay(range.to) })}
        </p>
        <details className={work.more} open={range.preset === "custom" || undefined}>
          <summary>{t("analytics.customDates")}<CaretDownIcon className={work.caret} size={16} aria-hidden /></summary>
          <form className="eq-analytics-dates" method="get" action="/workspace/admin/analytics">
            <input type="hidden" name="range" value="custom" />
            <div className="eq-field">
              <label htmlFor="analytics-from">{t("analytics.fromCustomOnly")}</label>
              <Input id="analytics-from" name="from" type="date" defaultValue={range.from} required />
            </div>
            <div className="eq-field">
              <label htmlFor="analytics-to">{t("analytics.toCustomOnly")}</label>
              <Input id="analytics-to" name="to" type="date" defaultValue={range.to} required />
            </div>
            <Action type="submit">{t("analytics.showReport")}</Action>
          </form>
        </details>
      </div>

      <Stats
        label={t("analytics.headlineNumbers")}
        items={[
          { value: formatCell(totals.reports), label: t("analytics.reportsCreated"), caption: t("analytics.lostLostFoundFound", { lost: number(totals.lost), found: number(totals.found) }) },
          { value: formatCell(totals.lost), label: t("analytics.lostReports"), caption: t("analytics.createdInRange") },
          { value: formatCell(totals.found), label: t("analytics.foundReports"), caption: t("analytics.createdInRange") },
          { value: formatCell(totals.returned), label: t("analytics.returned"), caption: t("analytics.returnRateValue1", { value1: formatPercent(totals.returnRate) }) },
        ]}
      />
      <div className={work.split}>
        <div>
          <TrendChart rows={summary.trend} />
        </div>
        <dl className="eq-analytics-timing">
          <div>
            <dt>{t("analytics.medianToReturn")}</dt>
            <dd>{formatHours(totals.medianHours)}</dd>
            <dd className={work.note}>{totals.medianHours === null ? t("analytics.needsThreeReturns") : t("analytics.foundReportToHandover")}</dd>
          </div>
          <div>
            <dt>{t("analytics.90thPercentile")}</dt>
            <dd>{formatHours(totals.p90Hours)}</dd>
            <dd className={work.note}>{totals.p90Hours === null ? t("analytics.needsThreeReturns") : t("analytics.slowestTenth")}</dd>
          </div>
        </dl>
      </div>
      <div className="eq-analytics-grid">
        <div>
          <CategoryBars rows={summary.categories} />
          <section className="eq-analytics-section">
            <FunnelChart funnel={funnel} />
            <dl className="eq-analytics-dl">
              <div><dt>{t("analytics.rejected")}</dt><dd>{formatCell(funnel.rejected)}</dd></div>
              <div><dt>{t("analytics.withdrawn")}</dt><dd>{formatCell(funnel.withdrawn)}</dd></div>
            </dl>
          </section>
        </div>
        <div>
          <ZoneHeatGrid zones={summary.zones} />
          <section className="eq-analytics-section">
            <h2>{t("analytics.matching")}</h2>
            <dl className="eq-analytics-dl">
              <div><dt>{t("analytics.suggestionsPublished")}</dt><dd>{formatCell(matching.suggestions)}</dd></div>
              <div><dt>{t("analytics.returnsInRange")}</dt><dd>{formatCell(matching.returns)}</dd></div>
              <div><dt>{t("analytics.returnsAfterASuggestion")}</dt><dd>{formatCell(matching.returnsAfterSuggestion)}</dd></div>
              <div><dt>{t("analytics.shareOfReturns")}</dt><dd>{shareCell}</dd></div>
            </dl>
            <p className={work.note}>{t("analytics.aReturnCountsAsAfterASuggestion")}</p>
          </section>
          <section className="eq-analytics-section">
            <h2>{t("analytics.openForOver30Days")}</h2>
            <dl className="eq-analytics-dl">
              <div><dt>{t("analytics.lostReports")}</dt><dd>{formatCell(open.lostOver30Days)}</dd></div>
              <div><dt>{t("analytics.foundReports")}</dt><dd>{formatCell(open.foundOver30Days)}</dd></div>
              <div><dt>{t("analytics.pendingClaims")}</dt><dd>{formatCell(open.pendingClaimsOver30Days)}</dd></div>
            </dl>
            <p className={work.note}>{t("analytics.snapshotAsOfNowThisDoesNot")}</p>
          </section>
        </div>
      </div>

      <p className="eq-helper eq-analytics-footnote">
        {t("analytics.privacyFootnote")}{" "}
        <Link href="/workspace/dashboard">{t("analytics.backToDashboard")}</Link>
      </p>
    </div>
  )
}
