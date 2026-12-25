# Rate limits

Sensitive actions are limited per signed-in account with fixed windows. The counters live in
`equista.rate_limit_buckets` (migration `0010_platform.sql`) and are checked by
`equista.consume_rate_limit`. Each row holds only the actor id, the action key, the window start
and a count.

| Policy | Limit | Applied to |
| --- | --- | --- |
| `report_create` | 10 per hour | Saving a new report (`saveReport` without an existing revision) |
| `report_update` | 30 per hour | Editing a report, and changing its status (`saveReport`, `changeReportStatus`) |
| `photo_upload` | 20 per hour | Saving a report with a new photo |
| `photo_search` | 10 per hour | Searching with a photo |
| `photo_assist` | 20 per hour | Asking the photo assistant for suggestions |
| `ownership_details` | 30 per hour | Saving hidden details of a found item |
| `claim_submit` | 5 per hour and 15 per day | Submitting a claim (`submitClaim`) |
| `claim_withdraw` | 10 per hour | Withdrawing a claim (`withdrawClaim`) |
| `return_thanks` | 10 per hour | Sending private thanks (`sendThanks`) |
| `watch_save` | 20 per hour | Saving or stopping a campus watch (`saveWatch`, `stopWatch`) |
| `staff_decision` | 120 per hour | Claim decisions, handovers, moderation, role changes and taxonomy edits |
| `tag_create` | 20 per day | Creating or replacing a belonging tag |
| `tag_found_report` | 10 per hour | Reporting an item found through its tag |
| `desk_custody` | 120 per hour | Desk intake, moves and disposal |
| `handover_regenerate` | 15 per hour | Making a new handover code |
| `data_export` | 3 per hour | **Download my data** in Account |
| `analytics_export` | 20 per hour | Administrator analytics CSV export |

The policy map is in `lib/rate-limit-policy.ts`. The database-backed check is `consumeRateLimit`
in `lib/rate-limit.ts`.

## Behaviour

- A rule counts an attempt only while its window is under the limit. A blocked attempt is not
  counted. When a policy has several rules, they are checked in order, so an attempt that passes
  the hourly rule but fails the daily rule still uses one hourly slot.
- A blocked form action returns a friendly message such as "You've done that a lot recently.
  Try again in 12 minutes." Redirect-based actions (`sendThanks`, `saveWatch`, `stopWatch`) have no
  message channel, so they reuse their existing unavailable notice.
- Windows are aligned to UTC boundaries, so a 1-hour window resets on the hour. The retry time is
  computed from the application clock and may be off by a few seconds if the clocks disagree.
- Pruning runs on about 2% of checks. It deletes windows that ended more than a day ago.

## Fail open

If the database call throws, `consumeRateLimit` logs a warning with the action name and error code
only, and lets the action continue. The limiter must never block the app because of its own
failure. The trade-off is that during a database outage the limits are not enforced. Those
actions already fail on their own database calls, so the exposure is small. Watch the warning
logs for sustained `Rate limit check skipped` entries.

## Tests

- `tests/rate-limit-db.test.mjs` runs the SQL against PGlite. It covers the limit, window reset,
  isolation between actors and actions, concurrent calls, invalid arguments, table privacy and
  pruning.
- `tests/rate-limit-policy.test.mjs` checks the policy values and the message and retry helpers.
