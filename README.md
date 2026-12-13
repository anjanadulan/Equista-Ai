# EquistaAI

**Campus lost and found that matches belongings to their owners, without putting proof of ownership on display.**

EquistaAI gives an NIBM campus one place to report lost and found items. Reports are matched in the background using text and photo embeddings plus campus context (category, zone, time). Owners claim an item with private evidence that only campus staff see, and a custodian releases it with a one-time handover code. Every step is role-checked, rate-limited and audited.

Built for the Higher Diploma in Software Engineering at the National Institute of Business Management (batch 2026.1F). The specification is in [docs/mvp.md](docs/mvp.md).

## What it does

| Role | Can |
| --- | --- |
| **Reporter** (every verified student or staff member) | Report a lost item, or a found item from just a photo. Browse and search campus listings, by text or by photo. Review ranked match suggestions. Claim an item with private evidence. Print QR belonging tags. Get inbox and push notifications. Earn return rewards. |
| **Custodian** | Review claims and private evidence, approve or reject them, and record a verified handover. Run the front desk: intake, storage locations, custody log, disposal. Moderate listings. |
| **Administrator** | Grant staff roles, manage categories and campus zones (including the campus map), review rewards, replay matching jobs, read the audit trail and view privacy-safe analytics. |

Roles are additive, so staff keep their own Reporter workspace. The interface is available in English, Sinhala and Tamil, in light and dark themes, and installs as a PWA.

## How it is built

- **Web app.** Next.js 16 (App Router, Server Actions) with React 19, Base UI primitives, Motion and Phosphor icons.
- **Identity.** Neon Auth with verified campus email (`@nibm.lk` and `@student.nibm.lk`).
- **Data.** Neon PostgreSQL with pgvector. Workflow rules, permissions and audit live in SQL functions (`db/migrations`), and the app calls them through per-domain repositories (`lib/<domain>/repository.ts`).
- **Photos.** A private Vercel Blob store. Photos are served only through short-lived signed grants.
- **Matching.** A Cloudflare Worker (`workers/matching`) drains the matching queue using Jina embeddings and optional GPT attribute extraction. The web app runs the same job code in-process right after a save, so results usually appear within seconds.

## Run it locally

Requires Node.js 24 or later.

```sh
npm ci
npm run db:migrate   # applies db/migrations transactionally, checksum-verified
npm run db:seed      # categories and campus zones only; no accounts or reports
npm run dev
```

Open `/workspace/register`, sign up with a campus mailbox, enter the emailed code, and you land in the Reporter workspace.

### Environment

Put these in `.env.local` (git-ignored) or the process environment. Keep every value server-side.

| Variable | Needed for |
| --- | --- |
| `DATABASE_URL` | Pooled Neon connection for the app |
| `DATABASE_URL_UNPOOLED` | Direct connection for migrations and database tests |
| `NEON_AUTH_BASE_URL`, `NEON_AUTH_COOKIE_SECRET` | Sign-in. Enable email/password with verification codes in Neon Auth. |
| `BLOB_READ_WRITE_TOKEN`, `REPORT_PHOTO_SIGNING_SECRET` | Photo uploads (a **private** Blob store) |
| `JINA_API_KEY` | Matching and search by photo. Without it, jobs wait for the Worker. |
| `OPENAI_API_KEY` | Optional item-attribute extraction during matching |
| `CLAIM_EVIDENCE_KEYS` | Encrypting private claim evidence ([details](docs/wave-6-claims-and-staff.md)) |
| `HANDOVER_CODE_KEY`, `HANDOVER_PUBLIC_ORIGIN` | Desk handover codes ([details](docs/custodian-desk.md)) |
| `TAG_CODE_SECRET`, `APP_ORIGIN` | QR belonging tags ([details](docs/item-tags.md)) |
| `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` | Web push ([details](docs/pwa.md)) |
| `RESEND_API_KEY`, `NOTIFICATION_EMAIL_FROM`, `NOTIFICATION_APP_ORIGIN` | Email notifications ([details](docs/notifications.md)) |
| `CRON_SECRET` | Notification and retention cron routes |

Point both database URLs and the Auth URL at the same Neon **development** branch. Never run fixtures or database tests against production.

### First administrator (operator only)

1. The approved administrator registers with their own campus email (`@nibm.lk` or `@student.nibm.lk`), verifies it, and opens the workspace once.
2. A trusted database operator sets `DATABASE_URL_UNPOOLED`, confirms its exact hostname in `EQUISTA_BOOTSTRAP_DATABASE_HOST`, and sets `EQUISTA_FIRST_ADMIN_EMAIL` to that verified address.
3. In that operator shell only, run `npm run db:bootstrap-admin`. It does not read `.env.local`, runs in one transaction, and refuses to run once any administrator has existed.

Grant later roles from **Staff roles** in the workspace, then clear the one-time settings. Read the [staging runbook](docs/equista-staging-runbook.md) before hosting it.

### Disposable test accounts (optional)

On a dedicated **disposable** database, set `EQUISTA_ALLOW_FIXTURES=disposable` and `EQUISTA_FIXTURE_DATABASE_HOST` to its hostname. Have four testers register and verify their own campus emails, set `SEED_REPORTER_EMAIL`, `SEED_FINDER_EMAIL`, `SEED_CUSTODIAN_EMAIL` and `SEED_ADMINISTRATOR_EMAIL`, then run `npm run db:seed -- --accounts`. The command refuses production runtime flags.

## Quality checks

```sh
npm run check        # typecheck, lint and the full test suite
npm run build
```

`npm test` runs every suite in `tests/` against an embedded PostgreSQL with pgvector (PGlite), with providers mocked, so it never needs a live database. `npm run test:wave3` and `npm run db:verify` run extra checks against the development branch in `.env.local`. CI runs typecheck, lint, tests and a build on every push.

Matching quality is measured offline. Run `npm run eval:ranking` and `npm run eval:keyword` on an empty development branch. The results and method are in [docs/wave-7-evaluation-results.md](docs/wave-7-evaluation-results.md) and [docs/evaluation-corpus-protocol.md](docs/evaluation-corpus-protocol.md).

## Project layout

```text
app/          routes: landing, auth, /workspace (by role), /account, API routes
components/   ui/ (shared controls), workspace/ (screens), auth/, pwa/
lib/          domain modules: reports, matching, claims, desk, tags, rewards, i18n …
db/           migrations, seed and admin bootstrap commands
workers/      Cloudflare matching Worker (shared with the in-app runner)
evaluation/   offline ranking evaluation, corpus tooling and sample photos
tests/        node:test suites
docs/         specification, delivery waves, feature and operator guides
```

## Documentation

- **Product:** [MVP specification](docs/mvp.md) · [Implementation waves](docs/implementation-waves.md) · [Evaluation results](docs/wave-7-evaluation-results.md)
- **Features:** [Photo-first reporting](docs/photo-first-reporting.md) · [Campus zones and map](docs/campus-zones.md) · [Match feedback](docs/match-feedback.md) · [Item tags](docs/item-tags.md) · [Custodian desk](docs/custodian-desk.md) · [Notifications](docs/notifications.md) · [PWA](docs/pwa.md) · [Languages](docs/i18n.md) · [Analytics](docs/analytics.md)
- **Operations:** [Staging runbook](docs/equista-staging-runbook.md) · [Privacy and retention](docs/privacy-and-retention.md) · [Rate limits](docs/rate-limits.md) · [Rewards operator guide](docs/rewards-operator-guide.md)
- **Build history:** [Wave 2 foundations](docs/wave-2-foundations.md) · [Wave 3 reports and keyword search](docs/wave-3-reports-and-keyword.md) · [Wave 4 background matching](docs/wave-4-background-matching.md) · [Wave 5 ranked matches](docs/wave-5-ranked-matches.md) · [Wave 6 claims and staff](docs/wave-6-claims-and-staff.md)
- **Demo:** [Viva demo script](docs/mid-viva-demo.md) · [Rewards walkthrough](docs/rewards-viva-walkthrough.md)
