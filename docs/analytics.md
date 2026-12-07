# Administrator analytics

The analytics page gives Administrators aggregate numbers about lost and found reports, returns, claims and open items. It is for campus oversight and for the final-year report. It never shows who reported, claimed or received an item.

- Page: `/workspace/admin/analytics` (Administrator navigation, "Analytics")
- CSV: `/api/admin/analytics/export` (same parameters as the page, rate limited to 20 per hour as `analytics_export`)
- Database: `equista.analytics_summary(actor, from, to)` and `equista.analytics_cell(count)` in `db/migrations/0019_analytics.sql`
- App code: `lib/analytics/` (range, model, CSV, repository), `components/workspace/analytics.tsx`, `charts.tsx`, `analytics-print.tsx`, `analytics.css`

## Access

The database function checks that the caller is an Administrator and raises an error otherwise, so the page and the export cannot bypass the check. The export route also returns 403 before doing any work. Responses are `Cache-Control: private, no-store`.

## Dates

- Every date is a **Colombo calendar date** (`Asia/Colombo`), the same zone the rest of the workspace uses.
- Ranges are inclusive.
- Presets:
  - **Last 30 days**: the 30 days ending today.
  - **This semester**: calendar halves. 1 January to today for January to June, and 1 July to today for July to December. This is an approximation of the university term. For the exact term, use **Custom dates**.
  - **All time**: 1 January 2000 to today.
  - **Custom dates**: any valid pair with the start on or before the end, spanning at most a hundred years. Invalid input falls back to the last 30 days.
- The week rows start on Monday.

## Metric definitions

| Metric | Definition |
| --- | --- |
| Reports created | Reports whose creation date is in the range. Hidden and cancelled reports are included, because they were still reported. |
| Lost / Found | Reports created in the range, by kind. |
| Returned | Found reports created in the range that have a completed handover. The handover can happen after the range ends. |
| Return rate | Returned divided by found reports created in the range. |
| Median and 90th percentile time to return | Hours from the found report's creation to its completed handover, for the returned set. Shown only when at least three items are returned. A handover recorded before the report's creation counts as zero hours. |
| Weekly trend (lost, found) | Reports by the week they were created. |
| Weekly trend (returned) | Completed handovers by the week they happened. This is a different basis from the other two series. |
| Reports by category | Counts by the category on each report's current revision. Lost, found and total are shown. |
| Lost reports by zone | Lost reports by the zone on each report's current revision. Drives the zone heat grid. |
| Claims funnel | The claims submitted in the range, as a cohort. **Submitted** is all of them. **Approved at least once** counts claims that are Approved or Handed over now, or that the audit trail shows were approved at any time. **Handed over** is claims with status Handed over, which means a completed handover is recorded. **Rejected** and **Withdrawn** are their current status. |
| Suggestions published | Match candidates created in the range. |
| Returns after a suggestion | Returned items whose claim names a lost report that was already suggested for that found report, with the suggestion created at or before the claim. |
| Share of returns after a suggestion | Returns after a suggestion divided by returned items. Shown only when the numerator and the denominator are both at least three. |
| Open for over 30 days | A snapshot as of now, not limited to the range: open lost reports, open found reports and pending claims created more than 30 days ago. |

### Limits of the matching metric

Claims do not store which suggestion they came from. The metric matches on the lost and found pair instead. It is therefore an estimate of "claimed after being suggested". A claim without a lost report link never counts as after a suggestion.

## Privacy rule: small cells

Any breakdown cell with fewer than three items is returned as NULL by the database, and shown as **<3** on the page and in the CSV. This covers:

- category and zone counts,
- weekly trend counts,
- funnel stages,
- the suggestion and after-suggestion counts,
- open-item counts.

Zero counts are suppressed too, so a zone with no lost reports shows `<3`. The rule is applied in the database, so suppressed values never leave it.

Other rules:

- Median and 90th percentile are not shown unless at least three items are returned.
- The share of returns after a suggestion is not shown unless its numerator is at least three.
- Totals (reports, lost, found, returned, return rate) are not suppressed. They do not identify a group on their own.

The output holds counts, dates and taxonomy names only. It has no names, emails, evidence, report text, claim or report identifiers.

**Known limit:** the rule is per cell. Someone who knows a total and every other cell can work out a suppressed value by subtraction. On a small campus, prefer a wider range over a narrow one. Do not publish a table with a single narrow group and a total together.

## Reading the CSV

The CSV is in long format, one measure per row, with the columns `section,item,measure,value`. Lines end with CRLF, and fields are quoted as needed under RFC 4180.

- `<3`: a suppressed count.
- `n/a`: a statistic that is not available (no found reports, or fewer than three returns).
- Text that starts with `=`, `+`, `-`, `@`, a tab or a carriage return is prefixed with an apostrophe. Category and zone names are typed by staff, so this stops them running as spreadsheet formulas.

## Printing and PDF

Use **Print report**, then choose "Save as PDF" in the browser's print dialog. The print stylesheet hides the navigation, the filters and the buttons, and keeps the panels on one page where it can.

## Using it for the final-year report

1. Open the page and choose **Custom dates**, or **This semester** if it matches the term.
2. Check the date line at the top. The page shows the range in Colombo time and when the report was generated.
3. Quote the definitions above, and say that counts under three are hidden to protect people.
4. Use the CSV (**Download CSV**) for an appendix, or **Print report** for a PDF.
5. Say which figures are snapshots: the open-item counts are as of the generation time.
6. Do not claim the matching share as an exact measure. It is the estimate described above.

Small campus numbers can make many cells show `<3`. In that case report the totals and the return timing, and explain the suppression rather than reconstructing the hidden cells.

## Verification

- `node --test tests/analytics-*.test.mjs` runs the PGlite database test (admin-only access, totals, return rate, median and p90, small-cell suppression, date ranges) and the CSV and range tests.
- The database test applies every migration in memory and never connects to the real database.
