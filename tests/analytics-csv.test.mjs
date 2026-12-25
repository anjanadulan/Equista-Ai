import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { createRequire } from "node:module"
import test from "node:test"
import { compileFunction } from "node:vm"
import ts from "typescript"
import {
  formatCell,
  durationParts,
  parseAnalyticsSummary,
} from "../lib/analytics/model.ts"
import { addDays, resolveRange } from "../lib/analytics/range.ts"

const require = createRequire(import.meta.url)

// Loads a TypeScript module the same way tests/retention-export.test.mjs does. Relative
// imports are served from `imports`, because Node's ESM loader does not add extensions.
function load(path, imports = {}) {
  const source = readFileSync(new URL(path, import.meta.url), "utf8")
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  })
  const exports = {}
  compileFunction(outputText, ["exports", "require"])(exports, (id) =>
    Object.hasOwn(imports, id) ? imports[id] : require(id)
  )
  return exports
}

const model = await import("../lib/analytics/model.ts")
const csv = load("../lib/analytics/csv.ts", { "./model": model })

test("fields with commas, quotes or line breaks are quoted, and quotes are doubled", () => {
  assert.equal(csv.escapeCsvField("Bags"), "Bags")
  assert.equal(csv.escapeCsvField("Bags, large"), '"Bags, large"')
  assert.equal(csv.escapeCsvField('Say "hi"'), '"Say ""hi"""')
  assert.equal(csv.escapeCsvField("line one\nline two"), '"line one\nline two"')
  assert.equal(csv.escapeCsvField("carriage\r\nreturn"), '"carriage\r\nreturn"')
  assert.equal(csv.escapeCsvField(null), "")
  assert.equal(csv.escapeCsvField(12), "12")
  assert.equal(csv.escapeCsvField(-3), "-3", "numbers are never treated as formulas")
  assert.equal(csv.escapeCsvField(Number.NaN), "")
})

test("text that a spreadsheet would run as a formula is neutralised", () => {
  for (const value of ["=HYPERLINK(\"http://x\")", "+SUM(A1)", "-2+3", "@cmd", "\tcmd", "\rcmd"]) {
    assert.equal(csv.guardFormula(value), `'${value}`, JSON.stringify(value))
    assert.equal(csv.escapeCsvField(value).replace(/^"|"$/g, "").startsWith("'"), true)
  }
  assert.equal(csv.guardFormula("Bags"), "Bags")
  assert.equal(csv.guardFormula("Lab 2 (north)"), "Lab 2 (north)")
  // A guarded value that also needs quoting keeps both protections.
  assert.equal(csv.escapeCsvField("=a,b"), `"'=a,b"`)
})

function sampleSummary(overrides = {}) {
  return {
    range: { from: "2026-11-11", to: "2026-12-10", timeZone: "Asia/Colombo" },
    generatedAt: "2026-12-10T04:00:00Z",
    totals: {
      reports: 9,
      lost: 5,
      found: 4,
      returned: 3,
      returnRate: 0.75,
      medianHours: 12,
      p90Hours: 26.4,
    },
    categories: [
      { name: "=cmd|' /C calc'!A0", lost: null, found: 4, total: 6 },
      { name: "Keys", lost: 3, found: null, total: 3 },
    ],
    zones: [
      { name: "Library", lost: 3 },
      { name: "Lab", lost: null },
    ],
    trend: [{ week: "2026-12-07", lost: null, found: 4, returned: 3 }],
    funnel: { submitted: 5, approved: 3, handedOver: 3, rejected: null, withdrawn: null },
    matching: { suggestions: 3, returns: 3, returnsAfterSuggestion: null, share: null },
    open: { lostOver30Days: 3, foundOver30Days: null, pendingClaimsOver30Days: null },
    ...overrides,
  }
}

test("the CSV uses CRLF lines, a fixed header and the small-cell label", () => {
  const text = csv.buildAnalyticsCsv(sampleSummary())
  const lines = text.split("\r\n")
  assert.equal(text.endsWith("\r\n"), true)
  assert.equal(lines[0], "section,item,measure,value")
  assert.ok(lines.includes("totals,all,reports,9"))
  assert.ok(lines.includes("totals,all,return_rate,0.75"))
  assert.ok(lines.includes("totals,all,median_hours,12"))
  assert.ok(lines.includes("open,lost,over_30_days,3"))
  // Suppressed counts are written as "<3", never as a number or blank.
  assert.ok(lines.includes("zone,Lab,lost,<3"))
  assert.ok(lines.includes("funnel,rejected,claims,<3"))
  assert.ok(lines.includes("open,found,over_30_days,<3"))
  // Unavailable statistics are written as "n/a".
  assert.ok(lines.includes("matching,returns_after_suggestion,share,n/a"))
})

test("formula-like category names cannot start a spreadsheet formula", () => {
  const text = csv.buildAnalyticsCsv(sampleSummary())
  const lines = text.split("\r\n")
  const guarded = lines.find((line) => line.includes("calc"))
  assert.ok(guarded, "the category row is present")
  assert.ok(guarded.startsWith("category,'=cmd|"), guarded)
  for (const line of lines) {
    const field = line.split(",")[1] ?? ""
    assert.equal(/^[=+\-@]/.test(field.replace(/^"/, "")), false, line)
  }
})

test("the CSV carries aggregates only, with no names, emails or report text", () => {
  const text = csv.buildAnalyticsCsv(sampleSummary())
  assert.equal(/@/.test(text), false)
  assert.equal(/Person|Black bag|Private detail/.test(text), false)
})

test("the summary parser refuses counts of one or two so the cell rule holds in code too", () => {
  assert.throws(() => parseAnalyticsSummary({ ...sampleSummary(), funnel: { ...sampleSummary().funnel, rejected: 1 } }))
  assert.throws(() => parseAnalyticsSummary({ ...sampleSummary(), zones: [{ name: "Lab", lost: 2 }] }))
  assert.throws(() => parseAnalyticsSummary(null))
  const parsed = parseAnalyticsSummary(sampleSummary())
  assert.equal(parsed.funnel.rejected, null)
  assert.equal(parsed.zones[0].lost, 3)
})

test("cells and hours format for the screen", () => {
  assert.equal(formatCell(null), "<3")
  assert.equal(formatCell(3), "3")
  assert.deepEqual(durationParts(0.1), { unit: "minutes", number: 6 })
  assert.deepEqual(durationParts(12), { unit: "hours", number: 12 })
  assert.deepEqual(durationParts(60), { unit: "days", number: 2.5 })
})

test("presets resolve to Colombo dates and bad input falls back to the last 30 days", () => {
  const today = "2026-12-10"
  assert.deepEqual(
    [resolveRange({ range: "30d" }, today).from, resolveRange({ range: "30d" }, today).to],
    ["2026-11-11", "2026-12-10"]
  )
  const semester = resolveRange({ range: "semester" }, today)
  assert.equal(semester.from, "2026-07-01")
  assert.equal(semester.to, "2026-12-10")
  assert.equal(resolveRange({ range: "semester" }, "2026-03-05").from, "2026-01-01")
  assert.equal(resolveRange({ range: "all" }, today).from, "2000-01-01")

  const custom = resolveRange({ range: "custom", from: "2026-01-05", to: "2026-02-03" }, today)
  assert.equal(custom.preset, "custom")
  assert.equal(custom.filename, "equista-analytics-2026-01-05-to-2026-02-03.csv")

  for (const input of [
    { range: "custom", from: "2026-02-03", to: "2026-01-05" },
    { range: "custom", from: "2026-02-30", to: "2026-03-01" },
    { range: "custom", from: "not-a-date", to: "2026-03-01" },
    { range: "yearly" },
    {},
  ]) {
    assert.equal(resolveRange(input, today).preset, "30d", JSON.stringify(input))
  }
  assert.equal(addDays("2026-03-01", -1), "2026-02-28")
})
