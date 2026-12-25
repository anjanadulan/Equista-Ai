// Hand-written charts for the analytics page. No chart library and no client JavaScript.
// Every chart has a figcaption, a name and description, a visible text value for each
// mark, and a visually hidden data table. Colour is never the only signal: series also differ
// by marker shape and dash pattern, and the zone list also prints its values.

import { getTranslator } from "@/lib/i18n/server"
import type { ReactNode } from "react"
import {
  SMALL_CELL_LABEL,
  type AnalyticsSummary,
  type Cell,
} from "@/lib/analytics/model"

// Colours are CSS custom properties from app/globals.css, so light and dark mode both work.
const muted = "var(--muted-foreground)"
const grid = "var(--analytics-gridline)"
const lineColour = { lost: "var(--analytics-lost)", found: "var(--analytics-found)", returned: "var(--analytics-returned)" }
const barColour = "var(--pastel-lavender)"
const funnelColours = ["var(--pastel-lavender)", "var(--pastel-orange)", "var(--pastel-mint)"]

type Series = "lost" | "found" | "returned"

function niceTop(value: number) {
  return Math.max(4, Math.ceil(value / 4) * 4)
}

function ramp(fraction: number) {
  const t = Math.min(1, Math.max(0, fraction))
  return `color-mix(in srgb, var(--ring) ${Math.round(12 + t * 88)}%, var(--background))`
}

/** Horizontal bars. They are plain elements, so the text keeps its size on every screen. */
function Bars({ label, rows }: {
  label: string
  rows: { name: string; value: string; share: number; note?: string; colour?: string }[]
}) {
  return (
    <div className="eq-analytics-bars" role="img" aria-label={label}>
      {rows.map(({ name, value, share, note, colour = barColour }) => (
        <div key={name}>
          <span>{name}</span>
          <strong>{value}</strong>
          <span className="eq-analytics-bar"><span style={{ width: share * 100 + "%", background: colour }} /></span>
          {note && <small>{note}</small>}
        </div>
      ))}
    </div>
  )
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
    // On the table itself the class has no effect on its width, so long headings widen the page.
    <div className="eq-sr-only">
      <table>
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
    </div>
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
      <Bars
        label={t("analytics.totalReportsPerCategoryWithLostAnd")}
        rows={rows.map((row) => ({
          name: row.name,
          value: formatCell(row.total),
          share: (row.total ?? 0) / max,
          note: t("analytics.lostFoundValues", { lost: formatCell(row.lost), found: formatCell(row.found) }),
        }))}
      />
    </ChartFigure>
  )
}

// Each zone has a swatch shaded by lost reports. Suppressed ones are hatched.
export async function ZoneHeatGrid({ zones }: { zones: AnalyticsSummary["zones"] }) {
  const { t, number } = await getTranslator()
  const formatCell = (cell: Cell) => cell === null ? SMALL_CELL_LABEL : number(cell)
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
      <div className="eq-analytics-zones" role="img" aria-label={t("analytics.heatGridOfLostReportsPerCampus")}>
        {zones.map((zone) => (
          <div key={zone.name}>
            <span style={zone.lost === null ? undefined : { background: ramp(zone.lost / max) }} />
            <span>{zone.name}</span>
            <strong>{formatCell(zone.lost)}</strong>
          </div>
        ))}
      </div>
      {zones.some((zone) => zone.lost) && (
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
      <Bars
        label={t("analytics.submittedApprovedAndHandedOverClaimsIn")}
        rows={stages.map(({ label, value }, index) => ({
          name: label, value: formatCell(value), share: (value ?? 0) / max, colour: funnelColours[index],
        }))}
      />
    </ChartFigure>
  )
}
