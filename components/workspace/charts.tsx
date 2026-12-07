// Hand-written SVG charts for the analytics page. No chart library and no client JavaScript.
// Every chart has a figcaption, an SVG title and description, a visible text value for each
// mark, and a visually hidden data table. Colour is never the only signal: series also differ
// by marker shape and dash pattern, and the heat grid also prints its values.

import type { ReactNode } from "react"
import {
  formatCell,
  SMALL_CELL_LABEL,
  type AnalyticsSummary,
  type Cell,
} from "@/lib/analytics/model"

const ink = "#211f25"
const paper = "#fffefa"
const muted = "#5c5764"
const lineColour = { lost: "#b4437a", found: "#2f6fb0", returned: "#3c7a2e" }
const barColour = "#5b408c"
const rampStart = [246, 239, 226] as const
const rampEnd = [91, 64, 140] as const

type Series = "lost" | "found" | "returned"

function niceTop(value: number) {
  return Math.max(4, Math.ceil(value / 4) * 4)
}

function weekLabel(iso: string) {
  return new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  })
}

function ramp(fraction: number) {
  const t = Math.min(1, Math.max(0, fraction))
  const [r, g, b] = rampStart.map((start, i) => Math.round(start + (rampEnd[i] - start) * t))
  return `rgb(${r} ${g} ${b})`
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
export function TrendChart({ rows }: { rows: AnalyticsSummary["trend"] }) {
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
    ? `Weekly lost, found and returned counts from ${weekLabel(first)} to ${weekLabel(last)}. Gaps are weeks with fewer than three items in a series.`
    : "No weeks in this range."

  return (
    <figure className="eq-analytics-figure" id="trend-chart">
      <figcaption className="eq-analytics-figure-title">
        <h2>Weekly trend</h2>
        <p className="eq-helper">Lost, found and returned by week (Monday start, Colombo time)</p>
      </figcaption>
      {rows.length ? (
        <>
          <svg
            className="eq-analytics-svg"
            role="img"
            aria-labelledby="trend-chart-name trend-chart-desc"
            viewBox={`0 0 ${width} ${height}`}
          >
            <title id="trend-chart-name">Weekly lost, found and returned</title>
            <desc id="trend-chart-desc">{description}</desc>
            {[0, 1, 2, 3, 4].map((step) => {
              const value = (yMax / 4) * step
              return (
                <g key={step}>
                  <line x1={left} x2={width - right} y1={y(value)} y2={y(value)} stroke="#e5e0d7" />
                  <text x={left - 8} y={y(value) + 4} textAnchor="end" fontSize="12" fill={muted}>
                    {value}
                  </text>
                </g>
              )
            })}
            {rows.map((row, index) =>
              index % labelEvery === 0 ? (
                <text key={row.week} x={x(index)} y={height - 22} textAnchor="middle" fontSize="11" fill={muted}>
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
          <ul className="eq-analytics-legend" aria-label="Legend">
            <li>
              <svg width="26" height="10" aria-hidden><line x1="0" y1="5" x2="26" y2="5" stroke={lineColour.lost} strokeWidth="2.5" /><circle cx="13" cy="5" r="4" fill={lineColour.lost} /></svg>
              Lost
            </li>
            <li>
              <svg width="26" height="10" aria-hidden><line x1="0" y1="5" x2="26" y2="5" stroke={lineColour.found} strokeWidth="2.5" strokeDasharray="6 4" /><rect x="9" y="1" width="8" height="8" fill={lineColour.found} /></svg>
              Found
            </li>
            <li>
              <svg width="26" height="10" aria-hidden><line x1="0" y1="5" x2="26" y2="5" stroke={lineColour.returned} strokeWidth="2.5" strokeDasharray="2 3" /><polygon points="13,0 18,9 8,9" fill={lineColour.returned} /></svg>
              Returned
            </li>
          </ul>
        </>
      ) : (
        <p className="eq-helper">No weeks in this range.</p>
      )}
      <DataTable
        caption="Weekly trend data"
        head={["Week", "Lost", "Found", "Returned"]}
        rows={rows.map((row) => [row.week, formatCell(row.lost), formatCell(row.found), formatCell(row.returned)])}
      />
    </figure>
  )
}

// Horizontal bars for categories. Each bar shows the total; lost and found are printed as text.
export function CategoryBars({ rows }: { rows: AnalyticsSummary["categories"] }) {
  const width = 360
  const rowHeight = 58
  const height = Math.max(1, rows.length) * rowHeight + 4
  const max = Math.max(1, ...rows.map((row) => row.total ?? 0))

  return (
    <ChartFigure
      id="category-chart"
      title="Reports by category"
      note="Bar length is the total. Lost and found counts are printed under each bar."
      table={
        <DataTable
          caption="Reports by category"
          head={["Category", "Lost", "Found", "Total"]}
          rows={rows.map((row) => [row.name, formatCell(row.lost), formatCell(row.found), formatCell(row.total)])}
        />
      }
    >
      <svg className="eq-analytics-svg" role="img" aria-labelledby="category-chart-name category-chart-desc" viewBox={`0 0 ${width} ${height}`}>
        <title id="category-chart-name">Reports by category</title>
        <desc id="category-chart-desc">Total reports per category with lost and found counts.</desc>
        {rows.map((row, index) => {
          const top = index * rowHeight
          const barWidth = row.total === null ? 0 : Math.max(3, (row.total / max) * width)
          return (
            <g key={row.name}>
              <text x="0" y={top + 14} fontSize="13" fontWeight="600" fill={ink}>
                {row.name}
              </text>
              <text x={width} y={top + 14} textAnchor="end" fontSize="13" fill={ink}>
                {formatCell(row.total)}
              </text>
              <rect x="0" y={top + 22} width={width} height="16" rx="8" fill="#ede9e4" />
              {row.total !== null && <rect x="0" y={top + 22} width={barWidth} height="16" rx="8" fill={barColour} />}
              <text x="0" y={top + 52} fontSize="11" fill={muted}>
                Lost {formatCell(row.lost)} · Found {formatCell(row.found)}
              </text>
            </g>
          )
        })}
      </svg>
    </ChartFigure>
  )
}

// Zone heat grid: each zone is a tile shaded by lost reports. Suppressed tiles are hatched.
export function ZoneHeatGrid({ zones }: { zones: AnalyticsSummary["zones"] }) {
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
      title="Lost reports by zone"
      note="Darker tiles have more lost reports. Hatched tiles have fewer than three."
      table={
        <DataTable
          caption="Lost reports by zone"
          head={["Zone", "Lost"]}
          rows={zones.map((zone) => [zone.name, formatCell(zone.lost)])}
        />
      }
    >
      <svg className="eq-analytics-svg" role="img" aria-labelledby="zone-heat-name zone-heat-desc" viewBox={`0 0 ${width} ${height}`}>
        <title id="zone-heat-name">Lost reports by zone</title>
        <desc id="zone-heat-desc">Heat grid of lost reports per campus zone. Hatched tiles are fewer than three.</desc>
        <defs>
          <pattern id="zone-hatch" width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
            <rect width="8" height="8" fill="#ede9e4" />
            <line x1="0" y1="0" x2="0" y2="8" stroke={muted} strokeWidth="3" />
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
          const textFill = count !== null && fraction > 0.45 ? paper : ink
          return (
            <g key={zone.name}>
              <rect x={x0} y={y0} width={tileW} height={tileH} rx="10" fill={fill} stroke="#33253633" />
              <text x={x0 + 8} y={y0 + 20} fontSize="12" fontWeight="600" fill={textFill}>
                {zone.name}
              </text>
              <text x={x0 + 8} y={y0 + 50} fontSize="20" fontWeight="700" fill={textFill}>
                {count === null ? SMALL_CELL_LABEL : count}
              </text>
            </g>
          )
        })}
      </svg>
      {zones.length > 0 && (
        <p className="eq-helper eq-analytics-scale">
          Scale: 0 to {max} lost reports
        </p>
      )}
    </ChartFigure>
  )
}

// Claims funnel for the cohort of claims submitted in range. Bars scale to the submitted count.
export function FunnelChart({ funnel }: { funnel: AnalyticsSummary["funnel"] }) {
  const stages: { label: string; value: Cell }[] = [
    { label: "Submitted", value: funnel.submitted },
    { label: "Approved at least once", value: funnel.approved },
    { label: "Handed over", value: funnel.handedOver },
  ]
  const width = 360
  const rowHeight = 56
  const height = stages.length * rowHeight + 4
  const max = Math.max(1, funnel.submitted ?? 0)

  return (
    <ChartFigure
      id="funnel-chart"
      title="Claims funnel"
      note="Claims submitted in the range. Rejected and withdrawn are listed below."
      table={
        <DataTable
          caption="Claims funnel"
          head={["Stage", "Claims"]}
          rows={[
            ...stages.map((stage) => [stage.label, formatCell(stage.value)]),
            ["Rejected", formatCell(funnel.rejected)],
            ["Withdrawn", formatCell(funnel.withdrawn)],
          ]}
        />
      }
    >
      <svg className="eq-analytics-svg" role="img" aria-labelledby="funnel-chart-name funnel-chart-desc" viewBox={`0 0 ${width} ${height}`}>
        <title id="funnel-chart-name">Claims funnel</title>
        <desc id="funnel-chart-desc">Submitted, approved and handed over claims in the range.</desc>
        {stages.map((stage, index) => {
          const top = index * rowHeight
          const barWidth = stage.value === null ? 0 : Math.max(3, (stage.value / max) * width)
          return (
            <g key={stage.label}>
              <text x="0" y={top + 14} fontSize="13" fontWeight="600" fill={ink}>
                {stage.label}
              </text>
              <text x={width} y={top + 14} textAnchor="end" fontSize="13" fill={ink}>
                {formatCell(stage.value)}
              </text>
              <rect x="0" y={top + 22} width={width} height="18" rx="9" fill="#ede9e4" />
              {stage.value !== null && <rect x="0" y={top + 22} width={barWidth} height="18" rx="9" fill={barColour} />}
            </g>
          )
        })}
      </svg>
    </ChartFigure>
  )
}
