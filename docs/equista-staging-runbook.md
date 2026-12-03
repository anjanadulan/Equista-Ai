# Equista: workspace acceptance and staging sign-off

**Scope:** This is a release checklist, not permission to deploy or use campus accounts. A successful local build does not verify email delivery, a private photo store, paid inference, a production database, or student usability. Keep recognition off by default and use fictional items.

## 1. Reproduce the local checks without credentials

Use Node 24+, the lockfile, and a new temporary **source-only** copy. Include intended untracked source and tests; a `git archive HEAD` alone will miss them before the first commit. Exclude `.env*`, local provider settings, `.git`, `.next`, generated caches and personal files. Install with `npm ci` in that copy or copy the matching installed dependencies. Start with a clean process environment and no database, identity, storage, or API credentials. Do not run scripts that auto-load a working checkout's `.env.local`.

```powershell
# Optional, but required to cover the real browser and two-session database race.
# Set to the actual local executables, not a hosted database or personal browser profile.
$env:EQUISTA_WAVE6_PG_BIN = 'C:\Program Files\PostgreSQL\18\bin'
$env:EQUISTA_CHROMIUM = 'C:\Program Files\Google\Chrome\Application\chrome.exe'
node --test --test-concurrency=2 "tests/*.test.mjs"
node node_modules/typescript/bin/tsc --noEmit --incremental false
npm run lint
python -B -m unittest discover -s services/clip

# Build only: the auth module requires these at import time. These values cannot sign
# into a campus account. Do not save or reuse them in staging.
$env:NEXT_TELEMETRY_DISABLED = '1'
$env:NEON_AUTH_BASE_URL = 'http://127.0.0.1:9/neon-auth'
$env:NEON_AUTH_COOKIE_SECRET = [Convert]::ToBase64String([Security.Cryptography.RandomNumberGenerator]::GetBytes(32))
npm run build
Remove-Item Env:NEON_AUTH_COOKIE_SECRET, Env:NEON_AUTH_BASE_URL
```

The Next.js build may fetch its configured public fonts. Use PowerShell 7+ for the example. Stop if a command fails; record exit codes and distinguish skipped tests from passes. Without `DATABASE_URL_UNPOOLED`, the two Wave 2/3 hosted-database tests intentionally skip. The browser test creates its own disposable profile. The PostgreSQL race uses only a temporary loopback cluster.

**Five-minute synthetic demo:** Show the report â†’ claim â†’ authorized handover and duplicate prevention in `tests/community-rewards-db.test.mjs` and `tests/wave-six-concurrency.test.mjs`. Show preset thank-yous, watchlist visibility and quiet hours in `tests/community.test.mjs`, then keyboard confirm/cancel and the mobile sheet in `tests/workspace-controls.browser.test.mjs`. These tests run with `node --test <file>`; they do not impersonate live users. For ranking, use the [held-out results and reproduction commands](wave-7-evaluation-results.md). The offline control encoders are **not Jina**.

## 2. Provision staging only after approval

| Owner | Required before testing |
| --- | --- |
| Release owner | Record the app revision or source snapshot, Worker version, migration set, and previous working versions; agree a rollback owner and stop conditions. Use a separate access-controlled deployment, an empty non-production Neon branch, backups with a tested restore, and isolated queues/Blob storage. Do not clone identifiable students into staging. |
| Identity / database operator | Point pooled, direct and Auth endpoints at the **same** staging branch, enable email verification, and ensure participants control four approved campus test mailboxes (lost reporter, finder, custodian, administrator). Authorize each participant and seed roles only after normal verification. No password collection, verification bypass or synthetic production signups. |
| App / Worker operator | Use independent server-side auth-cookie, photo-signing and versioned claim-evidence secrets; private Blob; restricted Worker database grants; separate provider credentials, queue/dead-letter queue and spending caps. Keep secrets out of clients, screenshots and logs. Wave 5 uses Jina, not the historical CLIP service. |

After verifying the target branch and recovery point, follow [the repository setup](../README.md) to migrate through `0010_private_community.sql`, seed taxonomy, and bootstrap the first approved staff administrator. Assign other verified staff via the workspace. Optional fictional report fixtures belong on separate disposable databases only. Run `npm run db:verify` and `npm run test:wave3` **only against staging**, plus the [Worker setup and failure walkthrough](wave-5-ranked-matches.md). Set the recognition flag only with the campus policy owner's approval using the [operator guide](rewards-operator-guide.md). No vouchers, cash, or backfill.

## 3. Pass the human walkthrough

Use separate, ordinary signed-in browser sessions; test desktop and mobile with a keyboard. Record role labels and outcomes, not email addresses, tokens, evidence or private photos.

| Exercise | Pass condition |
| --- | --- |
| Entry and permissions | Landing, sign-in and registration render. Signed-out report/rewards/staff URLs redirect to sign-in preserving an internal destination. A reporter cannot open staff review, another claimant's evidence or a private photo; an administrator cannot read claim evidence. An Auth outage never exposes protected data; check the user-visible error and recovery after restoration. |
| Report and discover | Finder and lost reporter post fictional reports. Check text-only, consented private photo, invalid upload, revoked consent and report closure. Keyword search works while inference is unavailable. Stale/hidden suggestions disappear; a third reporter cannot open a private match. |
| Claim and handover | Use [the claims walkthrough](wave-6-claims-and-staff.md): competing claim, withdrawal/rejection, staff approval, incomplete handover, completed handover and replay. Check final custody state and the redacted audit trail. |
| Recognition and community | With policy off: no credit. In a separate enabled test return: filing, matching and claiming earn zero; eligible finder earns **10 once** after verified handover. Confirm private history, first badge and campus progress. Test independent staff dispute, restore and reversal. Board aliases are opt-in; below five eligible credited opt-ins no ranks appear. Exercise the five-person and tie boundary with synthetic SQL fixtures unless a larger staging cohort is explicitly authorized. |
| Inbox and privacy | Only the claimant can send a preset thank-you after a completed return; repeat submission does not duplicate it. Recipient sees only the preset. Watch a category or zone; verify new eligible listings, dismissal, quiet hours, hiding/closing, and opt-out. No other reporter's contact details, ownership evidence, item photos or claim history appear in recognition surfaces. |
| Accessibility | Test keyboard selection, search, validation, Escape/cancel and focus return, touch controls, narrow widths, and slow network. Confirm the exact action fires once. Record failures and rerun after fixes. |

## 4. Rollback and pilot decision

Stop on unauthorized disclosure, duplicate credits, lost custody state, data/key mismatches or unexpected external traffic. Disable recognition via the documented flag; pause the staging consumer/dispatcher if matching is implicated. Keep keyword search available if safe. Do not delete the ledger, evidence key history, audit trail, or queue to hide a failure. Use the previous compatible app/Worker; do not downgrade schema blindly. If restore is needed, use a new isolated staging branch from the known recovery point and reconcile database, private photos and queue state before resuming.

Before any real pilot, name the campus sponsor, data custodian and contact for withdrawal/deletion; sign off on consent, private photo and evidence retention, access reviews, abuse handling, provider use and cleanup. Document how to remove consented test media and when backups expire. Test a restore using fictional records. Purge test accounts, objects and fixtures only within the approved staging scope.

Keep pilot approval separate from the local pass. The [evaluation protocol](wave-2-foundations.md#evaluation-protocol) requires a disjoint 150â€“300-item corpus, real provider validation, measured staging cold/warm latency (warm p95 â‰¤ 1 s at 5,000 reports), and â‰¥90% unaided completion within 3 minutes for reporting/claiming and 5 minutes for review. Record denominators and failures. Host deployment, institutional approval, real verified mailboxes and these pilot results are **not** established by this checklist.

