import Link from "next/link"
import { DownloadSimpleIcon } from "@phosphor-icons/react/dist/ssr"
import { dateText } from "@/lib/workspace/dates"
import {
  formatCell,
  formatHours,
  formatPercent,
  SMALL_CELL_LABEL,
  type AnalyticsSummary,
} from "@/lib/analytics/model"
import { ANALYTICS_TIME_ZONE, rangeQuery, type AnalyticsRange } from "@/lib/analytics/range"
import { PrintReportButton } from "./analytics-print"
import { CategoryBars, FunnelChart, TrendChart, ZoneHeatGrid } from "./charts"
import { PageHeading, Panel } from "./ui"
import "./analytics.css"

const presets = [
  { value: "30d", label: "Last 30 days" },
  { value: "semester", label: "This semester" },
  { value: "all", label: "All time" },
  { value: "custom", label: "Custom dates" },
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

export function AnalyticsScreen({
  summary,
  range,
}: {
  summary: AnalyticsSummary
  range: AnalyticsRange
}) {
  const { totals, matching, open, funnel } = summary
  const exportHref = `/api/admin/analytics/export?${rangeQuery(range)}`
  const shareCell =
    matching.returnsAfterSuggestion === null ? SMALL_CELL_LABEL : formatPercent(matching.share)

  return (
    <>
      <PageHeading
        title="Analytics"
        detail="Campus activity in aggregate: reports, returns, claims and open items. Groups under three are hidden."
        action={
          <div className="eq-analytics-actions">
            <a className="eq-action eq-action-secondary" href={exportHref}>
              <DownloadSimpleIcon size={17} aria-hidden />
              Download CSV
            </a>
            <PrintReportButton />
          </div>
        }
      />

      <form className="eq-analytics-range" method="get" action="/workspace/admin/analytics">
        <div className="eq-analytics-field">
          <label htmlFor="analytics-range">Date range</label>
          <select id="analytics-range" name="range" defaultValue={range.preset}>
            {presets.map((preset) => (
              <option key={preset.value} value={preset.value}>
                {preset.label}
              </option>
            ))}
          </select>
        </div>
        <div className="eq-analytics-field">
          <label htmlFor="analytics-from">From (custom only)</label>
          <input id="analytics-from" name="from" type="date" defaultValue={range.from} />
        </div>
        <div className="eq-analytics-field">
          <label htmlFor="analytics-to">To (custom only)</label>
          <input id="analytics-to" name="to" type="date" defaultValue={range.to} />
        </div>
        <button className="eq-action eq-action-primary" type="submit">
          Show report
        </button>
        <p className="eq-helper eq-analytics-range-note">
          {range.label}: {range.from} to {range.to} ({ANALYTICS_TIME_ZONE} time). Generated{" "}
          {dateText(summary.generatedAt, true, ANALYTICS_TIME_ZONE)}.
        </p>
      </form>

      <section className="eq-stat-grid eq-analytics-kpis" aria-label="Headline numbers">
        <Tile value={formatCell(totals.reports)} label="Reports created" detail={`${totals.lost} lost, ${totals.found} found`} tone="yellow" />
        <Tile value={formatCell(totals.lost)} label="Lost reports" detail="Created in range" tone="pink" />
        <Tile value={formatCell(totals.found)} label="Found reports" detail="Created in range" tone="blue" />
        <Tile
          value={formatCell(totals.returned)}
          label="Returned"
          detail={`Return rate ${formatPercent(totals.returnRate)}`}
          tone="green"
        />
        <Tile
          value={formatHours(totals.medianHours)}
          label="Median to return"
          detail={totals.medianHours === null ? "Needs three returns" : "Found report to handover"}
          tone="yellow"
        />
        <Tile
          value={formatHours(totals.p90Hours)}
          label="90th percentile"
          detail={totals.p90Hours === null ? "Needs three returns" : "Slowest tenth"}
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
            <dt>Rejected</dt>
            <dd>{formatCell(funnel.rejected)}</dd>
            <dt>Withdrawn</dt>
            <dd>{formatCell(funnel.withdrawn)}</dd>
          </dl>
        </Panel>
        <Panel className="eq-analytics-panel">
          <h2 className="eq-analytics-heading">Matching</h2>
          <dl className="eq-analytics-dl">
            <dt>Suggestions published</dt>
            <dd>{formatCell(matching.suggestions)}</dd>
            <dt>Returns in range</dt>
            <dd>{formatCell(matching.returns)}</dd>
            <dt>Returns after a suggestion</dt>
            <dd>{formatCell(matching.returnsAfterSuggestion)}</dd>
            <dt>Share of returns</dt>
            <dd>{shareCell}</dd>
          </dl>
          <p className="eq-helper">
            A return counts as after a suggestion when the claim names a lost report that was already
            suggested for that found report.
          </p>
        </Panel>
        <Panel className="eq-analytics-panel">
          <h2 className="eq-analytics-heading">Open for over 30 days</h2>
          <dl className="eq-analytics-dl">
            <dt>Lost reports</dt>
            <dd>{formatCell(open.lostOver30Days)}</dd>
            <dt>Found reports</dt>
            <dd>{formatCell(open.foundOver30Days)}</dd>
            <dt>Pending claims</dt>
            <dd>{formatCell(open.pendingClaimsOver30Days)}</dd>
          </dl>
          <p className="eq-helper">Snapshot as of now. This does not depend on the date range.</p>
        </Panel>
      </div>

      <p className="eq-helper eq-analytics-footnote">
        Definitions and the privacy rule are in <code>docs/analytics.md</code>.{" "}
        <Link href="/workspace/dashboard">Back to dashboard</Link>
      </p>
    </>
  )
}
