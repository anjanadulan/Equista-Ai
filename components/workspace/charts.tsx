// Hand-written SVG charts for the analytics page. No chart library and no client JavaScript.
// Every chart has a figcaption, an SVG title and description, a visible text value for each
// mark, and a visually hidden data table. Colour is never the only signal: series also differ
// by marker shape and dash pattern, and the heat grid also prints its values.

import { getTranslator } from "@/lib/i18n/server"
import type { ReactNode } from "react"
import {
  SMALL_CELL_LABEL,
  type AnalyticsSummary,
  type Cell,
} from "@/lib/analytics/model"

// Colours are CSS custom properties from app/globals.css, so light and dark mode both work.
const ink = "var(--foreground)"
const pastelInk = "var(--pastel-lavender-ink)"
const muted = "var(--muted-foreground)"
const track = "var(--analytics-track)"
const grid = "var(--analytics-gridline)"
const tileEdge = "color-mix(in srgb, var(--foreground) 20%, transparent)"
const lineColour = { lost: "var(--analytics-lost)", found: "var(--analytics-found)", returned: "var(--analytics-returned)" }
const barColour = "var(--pastel-lavender)"
const funnelColours = ["var(--pastel-lavender)", "var(--pastel-orange)", "var(--pastel-mint)"]

type Series = "lost" | "found" | "returned"

function niceTop(value: number) {
  return Math.max(4, Math.ceil(value / 4) * 4)
}

function ramp(fraction: number) {
  const t = Math.min(1, Math.max(0, fraction))
  return `color-mix(in srgb, var(--pastel-lavender) ${Math.round(t * 100)}%, #f7f4ff)`
}

export function DataTable({
  caption,
  head,
  rows,
}: {
  caption: string
  head: string[]
  rows: string[][]
}) {
  return (
    <table className="eq-sr-only">
      <caption>{caption}</caption>
      <thead>
        <tr>
          {head.map((heading) => (
            <th key={heading} scope="col">
              {heading}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.map((row) => (
          <tr key={row.join("|")}>
            {row.map((value, index) => (
              <td key={index}>{value}</td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  )
}

export function ChartFigure({
  id,
  title,
  note,
  children,
  table,
}: {
  id: string
  title: string
  note?: string
  children: ReactNode
  table: ReactNode
}) {
  return (
    <figure className="eq-analytics-figure" id={id}>
      <figcaption className="eq-analytics-figure-title">
        <h2>{title}</h2>
        {note && <p className="eq-helper">{note}</p>}
      </figcaption>
      {children}
      {table}
    </figure>
  )
}

// Weekly trend: one polyline per series, broken at suppressed weeks so gaps are visible.
export async function TrendChart({ rows }: { rows: AnalyticsSummary["trend"] }) {
  const { t, date, number } = await getTranslator()
  const formatCell = (cell: Cell) => cell === null ? SMALL_CELL_LABEL : number(cell)
  const weekLabel = (iso: string) => date(iso + "T00:00:00Z", { day: "numeric", month: "short", timeZone: "UTC" })
  const width = 640
  const height = 280
  const left = 44
  const right = 12
  const top = 16
  const bottom = 48
  const innerW = width - left - right
  const innerH = height - top - bottom

  const values = rows.flatMap((row) => [row.lost, row.found, row.returned]).filter((v): v is number => v !== null)
  const yMax = niceTop(Math.max(0, ...values))
  const x = (index: number) => (rows.length === 1 ? left + innerW / 2 : left + (index * innerW) / (rows.length - 1))
  const y = (value: number) => top + innerH - (value / yMax) * innerH
  const labelEvery = Math.max(1, Math.ceil(rows.length / 8))

  const series: Series[] = ["lost", "found", "returned"]
  const dash: Record<Series, string | undefined> = { lost: undefined, found: "6 4", returned: "2 3" }

  const segments = (key: Series) => {
    const runs: { index: number; value: number }[][] = []
    let current: { index: number; value: number }[] = []
    rows.forEach((row, index) => {
      const value = row[key]
      if (value === null) {
        if (current.length) runs.push(current)
        current = []
      } else {
        current.push({ index, value })
      }
    })
    if (current.length) runs.push(current)
    return runs
  }

  const first = rows[0]?.week
  const last = rows[rows.length - 1]?.week
  const description = rows.length
    ? t("analytics.trendDescription", { first: weekLabel(first), last: weekLabel(last) })
    : t("analytics.noWeeksInThisRange")

  return (
    <figure className="eq-analytics-figure" id="trend-chart">
      <figcaption className="eq-analytics-figure-title">
        <h2>{t("analytics.weeklyTrend")}</h2>
        <p className="eq-helper">{t("analytics.lostFoundAndReturnedByWeekMonday")}</p>
      </figcaption>
      {rows.length ? (
        <>
          <svg
            className="eq-analytics-svg"
            role="img"
            aria-labelledby="trend-chart-name trend-chart-desc"
            viewBox={`0 0 ${width} ${height}`}
          >
            <title id="trend-chart-name">{t("analytics.weeklyLostFoundAndReturned")}</title>
            <desc id="trend-chart-desc">{description}</desc>
            {[0, 1, 2, 3, 4].map((step) => {
              const value = (yMax / 4) * step
              return (
                <g key={step}>
                  <line x1={left} x2={width - right} y1={y(value)} y2={y(value)} style={{ stroke: grid }} />
                  <text x={left - 8} y={y(value) + 4} textAnchor="end" fontSize="12" style={{ fill: muted }}>
                    {number(value)}
                  </text>
                </g>
              )
            })}
            {rows.map((row, index) =>
              index % labelEvery === 0 ? (
                <text key={row.week} className="eq-analytics-date-label" x={x(index)} y={height - 22} textAnchor="middle" fontSize="12" style={{ fill: muted }}>
                  {weekLabel(row.week)}
                </text>
              ) : null
            )}
            {series.map((key) =>
              segments(key).map((run, runIndex) => (
                <polyline
                  key={`${key}-${runIndex}`}
                  fill="none"
                  stroke={lineColour[key]}
                  strokeWidth="2.5"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeDasharray={dash[key]}
                  points={run.map((point) => `${x(point.index)},${y(point.value)}`).join(" ")}
                />
              ))
            )}
            {series.flatMap((key) =>
              rows.map((row, index) => {
                const value = row[key]
                if (value === null) return null
                const cx = x(index)
                const cy = y(value)
                const colour = lineColour[key]
                if (key === "lost") return <circle key={`${key}-${index}`} cx={cx} cy={cy} r="4.5" fill={colour} />
                if (key === "found")
                  return <rect key={`${key}-${index}`} x={cx - 4} y={cy - 4} width="8" height="8" fill={colour} />
                return (
                  <polygon
                    key={`${key}-${index}`}
                    points={`${cx},${cy - 5} ${cx + 5},${cy + 4} ${cx - 5},${cy + 4}`}
                    fill={colour}
                  />
                )
              })
            )}
          </svg>
          <ul className="eq-analytics-legend" aria-label={t("analytics.legend")}>
            <li>
              <svg width="26" height="10" aria-hidden><line x1="0" y1="5" x2="26" y2="5" strokeWidth="2.5" style={{ stroke: lineColour.lost }} /><circle cx="13" cy="5" r="4" style={{ fill: lineColour.lost }} /></svg>
              {t("analytics.lost")}
            </li>
            <li>
              <svg width="26" height="10" aria-hidden><line x1="0" y1="5" x2="26" y2="5" strokeWidth="2.5" strokeDasharray="6 4" style={{ stroke: lineColour.found }} /><rect x="9" y="1" width="8" height="8" style={{ fill: lineColour.found }} /></svg>
              {t("analytics.found")}
            </li>
            <li>
              <svg width="26" height="10" aria-hidden><line x1="0" y1="5" x2="26" y2="5" strokeWidth="2.5" strokeDasharray="2 3" style={{ stroke: lineColour.returned }} /><polygon points="13,0 18,9 8,9" style={{ fill: lineColour.returned }} /></svg>
              {t("analytics.returned")}
            </li>
          </ul>
        </>
      ) : (
        <p className="eq-helper">{t("analytics.noWeeksInThisRange")}</p>
      )}
      <DataTable
        caption={t("analytics.weeklyTrendData")}
        head={[t("analytics.week"), t("analytics.lost"), t("analytics.found"), t("analytics.returned")]}
        rows={rows.map((row) => [weekLabel(row.week), formatCell(row.lost), formatCell(row.found), formatCell(row.returned)])}
      />
    </figure>
  )
}

// Horizontal bars for categories. Each bar shows the total; lost and found are printed as text.
export async function CategoryBars({ rows }: { rows: AnalyticsSummary["categories"] }) {
  const { t, number } = await getTranslator()
  const formatCell = (cell: Cell) => cell === null ? SMALL_CELL_LABEL : number(cell)
  const width = 360
  const rowHeight = 58
  const height = Math.max(1, rows.length) * rowHeight + 4
  const max = Math.max(1, ...rows.map((row) => row.total ?? 0))

  return (
    <ChartFigure
      id="category-chart"
      title={t("analytics.reportsByCategory")}
      note={t("analytics.barLengthIsTheTotalLostAnd")}
      table={
        <DataTable
          caption={t("analytics.reportsByCategory")}
          head={[t("analytics.category"), t("analytics.lost"), t("analytics.found"), t("analytics.total")]}
          rows={rows.map((row) => [row.name, formatCell(row.lost), formatCell(row.found), formatCell(row.total)])}
        />
      }
    >
      <svg className="eq-analytics-svg" role="img" aria-labelledby="category-chart-name category-chart-desc" viewBox={`0 0 ${width} ${height}`}>
        <title id="category-chart-name">{t("analytics.reportsByCategory")}</title>
        <desc id="category-chart-desc">{t("analytics.totalReportsPerCategoryWithLostAnd")}</desc>
        {rows.map((row, index) => {
          const top = index * rowHeight
          const barWidth = row.total === null ? 0 : (row.total / max) * width
          return (
            <g key={row.name}>
              <text x="0" y={top + 14} fontSize="13" fontWeight="600" style={{ fill: ink }}>
                {row.name}
              </text>
              <text x={width} y={top + 14} textAnchor="end" fontSize="13" style={{ fill: ink }}>
                {formatCell(row.total)}
              </text>
              <rect x="0" y={top + 22} width={width} height="16" rx="8" style={{ fill: track }} />
              {row.total !== null && <rect x="0" y={top + 22} width={barWidth} height="16" rx="8" style={{ fill: barColour }} />}
              <text x="0" y={top + 52} fontSize="12" style={{ fill: muted }}>
                {t("analytics.lostFoundValues", { lost: formatCell(row.lost), found: formatCell(row.found) })}
              </text>
            </g>
          )
        })}
      </svg>
    </ChartFigure>
  )
}

// Zone heat grid: each zone is a tile shaded by lost reports. Suppressed tiles are hatched.
export async function ZoneHeatGrid({ zones }: { zones: AnalyticsSummary["zones"] }) {
  const { t, number } = await getTranslator()
  const formatCell = (cell: Cell) => cell === null ? SMALL_CELL_LABEL : number(cell)
  const width = 360
  const columns = Math.min(3, Math.max(1, zones.length))
  const gap = 8
  const tileW = (width - gap * (columns - 1)) / columns
  const tileH = 66
  const rows = Math.ceil(zones.length / columns)
  const height = Math.max(1, rows) * (tileH + gap)
  const max = Math.max(1, ...zones.map((zone) => zone.lost ?? 0))

  return (
    <ChartFigure
      id="zone-heat"
      title={t("analytics.lostReportsByZone")}
      note={t("analytics.darkerTilesHaveMoreLostReportsHatched")}
      table={
        <DataTable
          caption={t("analytics.lostReportsByZone")}
          head={[t("analytics.zone"), t("analytics.lost")]}
          rows={zones.map((zone) => [zone.name, formatCell(zone.lost)])}
        />
      }
    >
      <svg className="eq-analytics-svg" role="img" aria-labelledby="zone-heat-name zone-heat-desc" viewBox={`0 0 ${width} ${height}`}>
        <title id="zone-heat-name">{t("analytics.lostReportsByZone")}</title>
        <desc id="zone-heat-desc">{t("analytics.heatGridOfLostReportsPerCampus")}</desc>
        <defs>
          <pattern id="zone-hatch" width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
            <rect width="8" height="8" style={{ fill: track }} />
            <line x1="0" y1="0" x2="0" y2="8" strokeWidth="3" style={{ stroke: muted }} />
          </pattern>
        </defs>
        {zones.map((zone, index) => {
          const col = index % columns
          const row = Math.floor(index / columns)
          const x0 = col * (tileW + gap)
          const y0 = row * (tileH + gap)
          const count = zone.lost
          const fraction = count === null ? 0 : count / max
          const fill = count === null ? "url(#zone-hatch)" : ramp(fraction)
          const textFill = count === null ? ink : pastelInk
          return (
            <g key={zone.name}>
              <rect x={x0} y={y0} width={tileW} height={tileH} rx="10" style={{ fill: fill, stroke: tileEdge }} />
              <text x={x0 + 8} y={y0 + 20} fontSize="12" fontWeight="600" style={{ fill: textFill }}>
                {zone.name}
              </text>
              <text x={x0 + 8} y={y0 + 50} fontSize="20" fontWeight="700" style={{ fill: textFill }}>
                {formatCell(count)}
              </text>
            </g>
          )
        })}
      </svg>
      {zones.length > 0 && (
        <p className="eq-helper eq-analytics-scale">
          {t("analytics.zoneScale", { count: max })}
        </p>
      )}
    </ChartFigure>
  )
}

// Claims funnel for the cohort of claims submitted in range. Bars scale to the submitted count.
export async function FunnelChart({ funnel }: { funnel: AnalyticsSummary["funnel"] }) {
  const { t, number } = await getTranslator()
  const formatCell = (cell: Cell) => cell === null ? SMALL_CELL_LABEL : number(cell)
  const stages: { label: string; value: Cell }[] = [
    { label: t("analytics.submitted"), value: funnel.submitted },
    { label: t("analytics.approvedAtLeastOnce"), value: funnel.approved },
    { label: t("analytics.handedOver"), value: funnel.handedOver },
  ]
  const width = 360
  const rowHeight = 56
  const height = stages.length * rowHeight + 4
  const max = Math.max(1, funnel.submitted ?? 0)

  return (
    <ChartFigure
      id="funnel-chart"
      title={t("analytics.claimsFunnel")}
      note={t("analytics.claimsSubmittedInTheRangeRejectedAnd")}
      table={
        <DataTable
          caption={t("analytics.claimsFunnel")}
          head={[t("analytics.stage"), t("analytics.claims")]}
          rows={[
            ...stages.map((stage) => [stage.label, formatCell(stage.value)]),
            [t("analytics.rejected"), formatCell(funnel.rejected)],
            [t("analytics.withdrawn"), formatCell(funnel.withdrawn)],
          ]}
        />
      }
    >
      <svg className="eq-analytics-svg" role="img" aria-labelledby="funnel-chart-name funnel-chart-desc" viewBox={`0 0 ${width} ${height}`}>
        <title id="funnel-chart-name">{t("analytics.claimsFunnel")}</title>
        <desc id="funnel-chart-desc">{t("analytics.submittedApprovedAndHandedOverClaimsIn")}</desc>
        {stages.map((stage, index) => {
          const top = index * rowHeight
          const barWidth = stage.value === null ? 0 : (stage.value / max) * width
          return (
            <g key={stage.label}>
              <text x="0" y={top + 14} fontSize="13" fontWeight="600" style={{ fill: ink }}>
                {stage.label}
              </text>
              <text x={width} y={top + 14} textAnchor="end" fontSize="13" style={{ fill: ink }}>
                {formatCell(stage.value)}
              </text>
              <rect x="0" y={top + 22} width={width} height="18" rx="9" style={{ fill: track }} />
              {stage.value !== null && <rect x="0" y={top + 22} width={barWidth} height="18" rx="9" style={{ fill: funnelColours[index] }} />}
            </g>
          )
        })}
      </svg>
    </ChartFigure>
  )
}
