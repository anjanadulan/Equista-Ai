# Verified-return recognition: operator guide

This is non-monetary recognition for a single NIBM campus. Installing migration
`0012_rewards_recognition.sql` does **not** enable points, publish a leaderboard, or
backfill previous returns. It does not change report, claim, or custody outcomes.
The user interface is under the reporter’s **Rewards** page.

## Before enabling

1. Obtain the campus policy owner’s approval for recognition and the rules below.
   Use a disposable database and synthetic identities for project demonstrations.
2. Apply the project migrations through the normal controlled release. In an
   approved environment, a database administrator may set the single campus
   flag: `UPDATE equista.settings SET rewards_enabled = true WHERE singleton;`.
   The web application never changes this flag. Setting it to false immediately
   stops accrual and hides the dashboard. Existing entries are retained; periods
   spent disabled are never backfilled. Do not enable as part of migration or seed.
3. No sponsor vouchers, cash, transfers, or item-value calculations are included.
   A real campus rollout needs separate approval, access review and staging tests.

## What is counted

- A verified campus reporter who found an item earns **10 points** when a
  different verified campus custodian records its completed handover to a
  different verified reporter. The existing claim must have an independent
  recorded approval. Reporting an item, making a match, submitting a claim or
  recording an incomplete attempt earns nothing.
- The award runs inside the same transaction as the physical handover. No
  polling, worker, API callback, replay job or post hoc imported award is needed.
- An active verified return counts toward personal impact and the campus total;
  enrollment on the board is irrelevant. Opted-in participants see levels, badges,
  and preset thank-you totals. The private activity list shows the latest 25 ledger events, newest
  first; disputed/reversed historical entries are labeled, not silently erased.
- Board and campus months use **Asia/Colombo**, based on the staff-recorded
  handover time. The campus goal is 30 verified returns. The board starts empty
  and publishes only when at least five opt-in, currently eligible reporters
  have active credit that month. It displays up to 50 pseudonyms, month points,
  shared competition ranks and lifetime badge, never item or identity details.
  Ties at the display cap are ordered by generated alias.
- The server generates aliases from random, **non-identity** values. Opting out
  deletes the association; rejoining generates a different alias. A fresh
  dashboard read immediately reflects changes; no external board or public
  cache is maintained. Readers with an already-open page must refresh it.

## Reviewing a disputed return

Open **Reward management** in the Administrator sidebar. Filter by Active,
Disputed or Reversed, and find the verified handover reference. Dispute pauses
recognition, Restore reinstates the same credit, and Reverse is permanent and
requires confirmation. Decisions appear in Audit trail. The page does not expose
claim evidence, edit balances, or opt people into the board.

This first release deliberately has no public identifier lookup or raw-evidence
screen in Rewards. Use the restricted staff handover record under the existing
institutional review process, not an alias or a reporter’s profile. The
server/database operator function accepts **only** the verified acting staff
identity, handover UUID, and a fixed decision:

```sql
-- Parameterized call from trusted staff tooling only; never accept an actor ID
-- from a reporter, URL, form, or unverified request body.
SELECT equista.review_reward($1::uuid, $2::uuid, $3::text);
```

- `dispute`: temporarily exclude the credit everywhere. `restore`: clear a
  dispute and restore the original month’s credit. `reverse`: resolve a
  dispute as invalid, permanently append one −10 compensating entry.
- Independent verified custodians or administrators only. The recipient,
  claimant, original confirming custodian and claim approver cannot adjudicate
  their own return. Return values: `saved` (also for an identical replay),
  `unavailable`, `invalid`, or `conflict`. Reversal is terminal.
- The decision and protected audit event are part of one transaction. Staff
  review does not reopen or erase custody, claim, or item history. Disabling the
  recognition flag does not prevent independent staff from resolving disputes.
- The database connector is server-only. Never expose table access or
  arbitrary actor-ID procedures directly to browser clients or database guests.

## Reproduce the checks without a hosted database

```powershell
node --test tests/community-rewards-db.test.mjs
$env:EQUISTA_WAVE6_PG_BIN = 'C:\Program Files\PostgreSQL\18\bin'
node --test tests/wave-six-concurrency.test.mjs
```

The first command runs the full migration chain in memory with pgvector, then
checks the real report → claim → approval → handover path. The second creates
an isolated PostgreSQL data directory and races two independent localhost
sessions. Neither command uses Neon, seed accounts, or a project environment file.
