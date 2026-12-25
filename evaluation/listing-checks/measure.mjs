// Measures the listing rules on written examples. Usage: node evaluation/listing-checks/measure.mjs
// "development" was open while the rules were written, and holds the examples of a later review.
// "heldout-1" was written after rules-1 and used to write rules-2. "heldout-2" was written after
// rules-2. "heldout-3" was written after rules-3 and measured once, so it must not be used to
// change a rule. See docs/custodian-desk.md.
import { readFileSync } from "node:fs"
import { pathToFileURL } from "node:url"

import { checkListing, LISTING_RULES_VERSION } from "../../lib/language/listing-rules.ts"

const split = (text) => {
  const [title, summary] = text.split(" | ")
  return { title, summary }
}

export function measure(name) {
  const { innocent, bad } = JSON.parse(readFileSync(new URL(name + ".json", import.meta.url), "utf8"))
  const rows = [
    ...Object.entries(innocent).flatMap(([way, texts]) => texts.map((text) => ({ way, text, want: null }))),
    ...Object.entries(bad).flatMap(([way, texts]) => texts.map(([want, text]) => ({ way, text, want }))),
  ].map((row) => ({ ...row, ...checkListing(split(row.text)) }))
  const count = (list) => ({
    total: list.length,
    clear: list.filter(({ outcome }) => outcome === "clear").length,
    flagged: list.filter(({ outcome }) => outcome === "flagged").length,
    hidden: list.filter(({ outcome }) => outcome === "hidden").length,
  })
  const good = rows.filter(({ want }) => !want)
  const wrong = rows.filter(({ want }) => want)
  return {
    innocent: count(good),
    bad: count(wrong),
    ways: Object.fromEntries(Object.keys(innocent).map((way) => [way, {
      innocent: count(good.filter((row) => row.way === way)),
      bad: count(wrong.filter((row) => row.way === way)),
    }])),
    /** Innocent listings that were not left alone, and bad ones that were. */
    mistakes: rows.filter(({ want, outcome }) => (want === null) !== (outcome === "clear")),
    /** Caught, but for another reason than the one written down. */
    otherReason: wrong.filter(({ want, outcome, reasons }) => outcome !== "clear" && !reasons.includes(want)),
  }
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  console.log("Rules: " + LISTING_RULES_VERSION)
  for (const name of process.argv.length > 2 ? process.argv.slice(2) : ["development", "heldout-1", "heldout-2", "heldout-3"]) {
    const { mistakes, otherReason, innocent, bad, ways } = measure(name)
    console.log("\n" + name)
    console.table({ innocent, bad, ...Object.fromEntries(Object.entries(ways).flatMap(([way, sides]) =>
      Object.entries(sides).map(([side, numbers]) => [way + " " + side, numbers]))) })
    for (const { want, text, outcome, reasons } of [...mistakes, ...otherReason])
      console.log(`  ${want ?? "innocent"} -> ${outcome} ${reasons.join(",")}: ${text}`)
  }
}
