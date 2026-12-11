# Database simplification plan

Status: **done** (2026-12-10), commits `02ef852` (squash), `5e08809` (consolidations), `b40d6ba` (repositories). Originally written against `2590e77`.

## Outcome

- `db/migrations/` holds 11 domain files (core, identity, catalogue, reports, claims, matching, custody, community, notifications, platform, analytics). The old 22 files live in `db/migrations-archive/` and are not applied. The squash was proven schema-identical with `scripts/schema-snapshot.mjs` before any change was made.
- Done from §2: `settings` replaces the three policy tables; `lock_workflow_now()`; every object revoked from PUBLIC; one photo-consent column with `photo_matchable()`; `clip_version` renamed to `model_version`; `rank_clip` dropped; `held_by_desk` replaced by `is_desk_report()`; `notification_deliveries` replaces the two delivery tables; `delete_account` also clears notifications and dismissed listings; `current_reports` view; all app SQL in `lib/<domain>/repository.ts`.
- Not done, deliberately: folding `match_alerts` and thanks into `notifications` would change what users see in the inbox and when alerts are emailed. Gap C1 (tag found at desk → desk_items) needs a product decision about which desk location to use. `has_role()` was skipped, because most role checks also take a `FOR SHARE` lock that a boolean helper would drop.
- Since there is no data to preserve, schema changes are now made by editing the domain files and rebuilding the database. Once real data exists, go back to append-only numbered migrations.

---


## 1. Where things stand

The schema grew one wave at a time. Each wave added a migration that either created new tables or rewrote existing functions in place. Nothing was ever removed.

| Measure | Now |
| --- | --- |
| Migration files | 22 (0001–0022), about 5,700 lines of SQL |
| Tables | 38 in schema `equista`, plus `public.equista_schema_migrations` |
| SQL functions | 117 distinct, 155 definitions. 31 functions were rewritten at least once (`transition_report` 4×; `save_report`, `decide_claim`, `record_handover`, `claim_entry_eligible` and `matching_clip_version` 3× each) |
| Tables or columns ever dropped | 0 |
| Places that query the DB | ~35 files. About 15 of them are outside any `repository.ts`, including server actions in `app/` and one page (`admin/matching/page.tsx`) |

To find the current definition of a function, you have to open the highest-numbered migration that mentions it. That is the main reason the database feels scattered.

### The concrete problems

**A. One fact is stored in several places**

| Fact | Where it lives today |
| --- | --- |
| "This found item is at the desk" | `reports.held_by_desk` (only ever set to true, never cleared), `desk_items.ended_at`, `desk_custody_events`, `item_tag_found_reports.custody` (text), and narrative text in the report details |
| "Notification was read" | `notifications.read_at`, `match_alerts.read_at`, `return_thanks.read_at`, merged at runtime by the `inbox_entries` UNION view |
| "Deliver this notification" | `notification_outbox` (email) and `notification_push_deliveries` (push). Two copies of the lease/attempt/backoff logic, plus a third copy in `matching_jobs` |
| "Photo may be used for matching" | `report_photos.matching_approved` (bool) **and** `matching_approval_model`. The predicate `matching_approved AND matching_approval_model = clip_version` is repeated 8+ times |
| "Model version" | `report_embeddings.model_version`, `matching_jobs.clip_version`, `match_candidates.clip_version`, `report_photos.matching_approval_model`, and literals inside 0011. `matching_clip_version()` returns a Jina string even though the name says CLIP |
| Settings and policy | Three singleton tables (`reward_policy`, `retention_policy`, `desk_policy`). Many more constants are hard-coded in function bodies: match cutoff `0.988999`, band `0.649771`, photo similarity `0.2`, analytics small-cell `3` (3 places), reward `10` points / threshold `5` / campus target `30`, email domain regex (2 places), zone shape list in a CHECK |
| Preferences | Quiet hours in `campus_watches` (push delivery ignores them), locale in `profiles.locale` (no database code reads it; notification copy is frozen English), push endpoints in `push_subscriptions` |

**B. Checks repeated inline instead of in one helper**

- `role = 'X' AND deleted_at IS NULL` is pasted into dozens of function bodies across 0014–0022, and some bodies forget the `deleted_at` half. Liveness is also enforced by the 0014 `*_live_actor` triggers, so it is checked twice.
- `pg_advisory_xact_lock(1855627294, 2)` is pasted 43 times. Lock key 3 (push) is a separate namespace with no shared constant.
- The "current revision" join `(revision.report_id, revision.revision) = (report.id, report.current_revision)` appears in ~9 TypeScript queries and in many SQL functions.
- The "rejected candidate" filter is pasted 3 times in 0017.

**C. Gaps found while reading (verified in the SQL)**

1. `report_item_tag_found` (0021) never touches `desk_items` or `held_by_desk`. A tag reported as "left with the security desk" therefore creates a report the desk system doesn't know about.
2. `publish_matching_candidates` writes `match_alerts` directly and never creates a `notifications` row. Match alerts are never emailed or pushed.
3. `delete_account` clears only `reward_participants` and `campus_watches`, then renames the profile. Notifications, thanks and the private details in report revisions are left in place.
4. `rank_clip` (0003) is CLIP-era. Only `tests/wave-two-db.test.mjs` and `evaluation/wave7-heldout.mjs` still call it.

Reported by the subagent review but not yet re-checked by hand: `send_return_thanks` has no live-profile guard; `scan_item_tag` shows the owner's label to any signed-in user; analytics `returned` totals and the weekly trend use different date bases; `db/admin.mjs` seeding records role changes with the admin as actor; `assign_staff_role` writes no audit row.

## 2. Target shape

The same features, grouped into **8 domains**. Each table and each function is defined exactly once, in its domain's file.

| Domain | Tables (after) | Change from today |
| --- | --- | --- |
| **identity** | `profiles` | Gains `quiet_from` / `quiet_to` (moved from `campus_watches`). Keeps `role` as the single enum: 0015 already made roles additive without a new table, and one column is simpler than a join table |
| **catalogue** | `categories`, `zones`, `zone_adjacency`, `desk_locations` | `desk_locations` joins the same taxonomy helper (`manage_taxonomy`) instead of its own add/rename/retire copy |
| **reports** | `reports`, `report_revisions`, `report_photos` | Drop `reports.held_by_desk` (derived from `desk_items`). Drop `report_photos.matching_approved` (keep one `matching_consent_model text NULL`). New view `current_reports` |
| **matching** | `matching_jobs`, `report_embeddings`, `match_candidates`, `match_feedback` | Rename `clip_version` to `model_version` everywhere. `match_alerts` goes away (see notifications). `report_autofill_outcomes` gains `actor_id`, `report_id`, `created_at`, or is dropped |
| **claims** | `claims`, `claim_evidence`, `handovers`, `handover_codes` | No structural change; this domain is the healthiest |
| **custody** | `desk_items`, `desk_custody_events`, `item_tags`, `item_tag_found_reports` | `desk_items` becomes the single "held at desk" truth. Tag-found-at-desk goes through `save_desk_intake`. Drop `item_tag_found_reports.custody` |
| **notifications** | `notifications`, `notification_deliveries`, `push_subscriptions` | One inbox table (match alerts and thanks become `notifications` rows with a `kind`). One delivery table `(notification_id, channel email/push, subscription_id NULL, attempts, lease_token, lease_until, next_attempt_at, delivered_at, failed_at)` replaces outbox + push deliveries. `inbox_entries` UNION view goes away |
| **community & rewards** | `return_thanks`, `campus_watches`, `dismissed_watch_listings`, `reward_participants`, `reward_ledger`, `reward_reviews` | `return_thanks.read_at` goes away (the notification carries it) |
| **platform** | `settings` (one row), `audit_events`, `rate_limit_buckets`, `purged_photos` | `settings` replaces the three `*_policy` tables and holds the hard-coded tuning constants listed in §1A, as typed columns with CHECKs |

Net effect: **38 → 34 tables** (match_alerts, notification_push_deliveries and the three `*_policy` tables go; `settings` arrives). The bigger win is that each fact has one home and every remaining function appears once.

### Shared helpers (defined once, in `00_core.sql`)

```sql
equista.has_role(actor uuid, role account_role) RETURNS boolean   -- includes deleted_at IS NULL
equista.require_live_actor(actor uuid)                            -- raises if deleted
equista.lock_workflow_now()                                       -- wraps lock (1855627294, 2)
equista.matching_model_version() RETURNS text                     -- replaces matching_clip_version
equista.photo_matchable(report_id, revision) RETURNS boolean      -- the 8× consent predicate
equista.setting(...) / view equista.current_settings
VIEW equista.current_reports   -- report + current revision + category + zone + is_at_desk
```

## 3. File layout

Replace the 22 historical migrations with a **domain-ordered baseline**. The migration runner (`db/admin.mjs`) already applies `^\d{4}_[a-z_]+\.sql$` in sorted order, so it needs no change. The tests and evaluation scripts that load `db/migrations/` with PGlite keep working.

```
db/migrations/
  0001_core.sql            schema, enums, shared helpers, settings, audit
  0002_identity.sql        profiles
  0003_catalogue.sql       categories, zones, zone_adjacency, desk_locations, manage_taxonomy
  0004_reports.sql         reports, revisions, photos, current_reports, save/transition/search
  0005_matching.sql        jobs, embeddings, candidates, feedback, scoring, worker API
  0006_claims.sql          claims, evidence, handovers, handover_codes, decide/record
  0007_custody.sql         desk_items, custody events, item tags
  0008_notifications.sql   notifications, deliveries, push_subscriptions, notify_* triggers
  0009_community.sql       thanks, watches, rewards
  0010_platform.sql        rate limits, retention, account delete/export
  0011_analytics.sql       analytics_summary
db/migrations-archive/     the old 0001–0022, kept for reference, not applied
```

Rule for future changes: new numbered migrations are append-only. When a function changes, the new migration replaces it, **and** the same edit goes into a `db/schema/<domain>.sql` reference copy. That way "where is the current version?" always has one answer. (Optional: a test that checks the reference copies match a fresh migrate.)

## 4. Application layer

- **One repository per domain** under `lib/<domain>/repository.ts`. Move SQL out of `app/**/actions.ts`, `app/.../admin/matching/page.tsx`, `app/account/actions.ts`, and the loose `lib/*` files (`auth/viewer.ts`, `account/*`, `rate-limit.ts`, `retention/run.ts`, `notifications/email.ts`, `push/*`, `i18n/actions.ts`, `community/actions.ts`, `claims/evidence.ts`, `desk/codes.ts`, `photo-search/actions.ts`, `autofill/actions.ts`).
- Server actions call repository functions only; they contain no SQL.
- Queries read `equista.current_reports` instead of re-writing the revision join.
- Keep `lib/db.ts` as the only client factory for the Next app. The Cloudflare matching worker keeps its own `neon()` (different runtime and env var), which is fine.
- `model.ts` files stay types-only, as they are now.

## 5. Execution order

Each phase lands as its own commit and keeps `npm run check` and the DB tests green.

**Phase 0: safety net**
1. Create a Neon branch of the current database.
2. Dump the current schema (`pg_dump --schema-only --schema=equista`) from a fresh PGlite migrate. This is the "before" reference.
3. Confirm the whole test suite passes on the current chain.

**Phase 1: squash with zero behaviour change** (fixes the scatter by itself)
1. Write the 11 domain files from the *latest* definition of every object.
2. Migrate a fresh DB with the new files and diff its schema dump against the Phase 0 dump. The target is an identical dump apart from ordering.
3. Run the full tests. Move the old files to `db/migrations-archive/`.

**Phase 2: consolidations** (one migration and one commit each, in this order, smallest risk first)
1. Shared helpers plus the `settings` table. Rewrite function bodies to use them.
2. Photo consent: one column, `photo_matchable()`, rename `clip_version` to `model_version`.
3. Custody single source: drop `held_by_desk`, route tag-found-at-desk through desk intake (fixes gap C1).
4. Notifications: fold `match_alerts` and thanks read state into `notifications`, and merge the two delivery tables (fixes gap C2; push can then respect quiet hours on `profiles`).
5. `delete_account` scrubs notifications, thanks and private details (gap C3).
6. Remove dead code: `rank_clip` and whatever the evaluation scripts no longer need.

**Phase 3: application layer.** Repositories, the `current_reports` view in queries, and no SQL in `app/`.

**Phase 4: docs.** Update `docs/wave-*.md` references to point at the domain files. Add an ER diagram to this doc.

## 6. Decision needed before Phase 1

**Existing databases.** The runner rejects a database whose applied list names files that no longer exist ("Applied migration is missing"). There are two options:

- **(a) Rebuild staging from the baseline.** Simplest. Use this if the staging data can be re-seeded with `npm run db:seed`.
- **(b) Teach the runner a baseline marker.** If `equista_schema_migrations` contains all 22 old names with their checksums, record the new baseline as applied without running it. Use this if the staging data must be kept.

For a final-year project with seeded data, (a) is recommended.
