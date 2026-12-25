# EquistaAI

**Campus lost and found that matches belongings to their owners, without putting proof of ownership on display.**

EquistaAI gives an NIBM campus one place to report lost and found items. Reports are matched in the background by their text and photos, in English, Sinhala, Tamil and romanised spellings. Clear claims on low-value items are approved at once by fixed rules. A custodian decides the rest, and checks everyone at the desk before the item is released with a one-time code. Every step is role-checked, rate-limited and audited.

**The main idea: an answer only counts as proof if the app never showed it to the claimant.** Without this, anyone could post a fake "lost black wallet" report, get matched, look at the finder's photo and describe it as proof. So:

- people who are matched see only a grey blur of the photo;
- the finder can write hidden questions, and claimants have to answer them;
- a right answer that was already public earns nothing;
- the custodian sees which answers prove something and decides, except for [clear cases](docs/ownership-proof.md#8-instant-approval), which staff check at the desk.

[How it works](docs/ownership-proof.md), including what it cannot stop.

## See it in two minutes

```sh
npm ci
npm run demo
```

Open http://localhost:3100/workspace/sign-in. The demo is the real app with invented people and items, an in-memory database and simulated AI. It needs no key, no database and no `.env.local`, and it cannot reach the live system. [Accounts and items](docs/demo-environment.md) · [5-minute script](docs/viva-guide.md)

Built for the Higher Diploma in Software Engineering at the National Institute of Business Management (batch 2026.1F). The specification is in [docs/mvp.md](docs/mvp.md).

## What it does

| Role | Can |
| --- | --- |
| **Reporter** (every verified student or staff member) | Report a lost item, or a found item from just a photo. Add hidden questions to a find. Browse and search campus listings, by text or by photo. Review match suggestions with reasons. Claim an item by answering its questions or describing it. Print QR belonging tags. Get inbox and push notifications. Earn return rewards. |
| **Custodian** | See which answers prove something and which were already public. Approve or reject claims and record a verified handover. Nobody can decide claims on an item they claim themselves. Run the front desk: intake, storage locations, custody log, disposal. Moderate listings. |
| **Administrator** | Grant staff roles, manage categories and campus zones (including the campus map), review rewards, replay matching jobs, read the audit trail and view privacy-safe analytics. |

Roles are additive, so staff keep their own Reporter workspace. The interface is available in English, Sinhala and Tamil, in light and dark themes, and installs as a PWA.

## How it is built

- **Web app.** Next.js 16 (App Router, Server Actions) with React 19, Base UI primitives, Motion and Phosphor icons.
- **Identity.** Neon Auth with verified campus email (`@nibm.lk` and `@student.nibm.lk`).
- **Data.** Neon PostgreSQL with pgvector. Workflow rules, permissions and audit live in SQL functions (`db/migrations`), and the app calls them through per-domain repositories (`lib/<domain>/repository.ts`).
- **Photos.** A private Vercel Blob store. Photos are served only through short-lived signed grants. The blurred version is made on the server, so the detail is not in the file.
- **Ownership checks.** `lib/ownership` compares and scores answers on our own server. Questions and answers are encrypted before they reach the database and never go to an AI provider.
- **Matching.** A Cloudflare Worker (`workers/matching`) drains the matching queue using Jina embeddings. Item types and colours are read with our own word lists in four kinds of writing (`lib/language`). The web app runs the same job code in-process right after a save, so results usually appear within seconds.

## Run it against your own database

For demos and screenshots use `npm run demo` above. This section is for development with real services.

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
| `CLAIM_EVIDENCE_KEYS` | **Required for claims and hidden questions.** Encrypts them ([how to make one](docs/wave-6-claims-and-staff.md)). Keep every old version. |
| `OPENAI_API_KEY` | Optional. Only for suggestions from a found photo, after the finder agrees. Matching does not use it. |
| `OPENAI_PHOTO_MODEL` | Optional. Another model for those suggestions ([default](docs/photo-first-reporting.md)) |
| `HANDOVER_CODE_KEY`, `HANDOVER_PUBLIC_ORIGIN` | Desk handover codes ([details](docs/custodian-desk.md)) |
| `TAG_CODE_SECRET`, `APP_ORIGIN` | QR belonging tags ([details](docs/item-tags.md)) |
| `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` | Web push ([details](docs/pwa.md)) |
| `RESEND_API_KEY`, `NOTIFICATION_EMAIL_FROM`, `NOTIFICATION_APP_ORIGIN` | Email notifications ([details](docs/notifications.md)) |
| `CRON_SECRET` | The two daily jobs in `vercel.json` ([details](docs/deployment.md#scheduled-jobs)) |

Point both database URLs and the Auth URL at the same Neon **development** branch. Never run fixtures or database tests against production. Look at the hostname in `.env.local` before every `db:` command, because those commands use whatever is there.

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

`npm run demo:rehearsal` plays the whole story in Chrome on a running demo and fails on any wrong state.

Matching is measured offline on synthetic texts, not on real campus reports. `node evaluation/multilingual/run.mjs` repeats the [v3 results](docs/evaluation-v3.md) without network or keys, and `node evaluation/ownership-impostor.mjs` repeats the [ownership simulation](docs/ownership-proof.md#7-simulation). The [older v2 results](docs/wave-7-evaluation-results.md) and the [plan for a real corpus](docs/evaluation-corpus-protocol.md) are kept too.

Migrations 0014, 0015 and 0016 (ownership checks, matching v3, and receiving items at the desk) have not been applied to a real database yet. Neither has 0017 (instant approval of clear claims). Neither has 0018 (rules that check public listings). Follow the [release order](docs/deployment.md).

## Project layout

```text
app/          routes: landing, auth, /workspace (by role), /account, API routes
components/   ui/ (shared controls), workspace/ (screens), auth/, pwa/
lib/          domain modules: reports, ownership, matching, language, claims, desk, tags, i18n …
db/           migrations, seed and admin bootstrap commands
workers/      Cloudflare matching Worker (shared with the in-app runner)
evaluation/   matching evaluation, ownership simulation and sample photos
scripts/      local demo, screenshots and rehearsal
tests/        node:test suites
docs/         specification, delivery waves, feature and operator guides
```

## Documentation

- **Product:** [MVP specification](docs/mvp.md) · [Implementation waves](docs/implementation-waves.md) · [Matching results](docs/evaluation-v3.md) · [Older results](docs/wave-7-evaluation-results.md)
- **Features:** [Ownership proof](docs/ownership-proof.md) · [Photo-first reporting](docs/photo-first-reporting.md) · [Campus zones and map](docs/campus-zones.md) · [Matching and search](docs/match-feedback.md) · [Item tags](docs/item-tags.md) · [Custodian desk](docs/custodian-desk.md) · [Notifications](docs/notifications.md) · [PWA](docs/pwa.md) · [Languages](docs/i18n.md) · [Analytics](docs/analytics.md)
- **Operations:** [Deployment and scheduled jobs](docs/deployment.md) · [Staging runbook](docs/equista-staging-runbook.md) · [Privacy and retention](docs/privacy-and-retention.md) · [Rate limits](docs/rate-limits.md) · [Rewards operator guide](docs/rewards-operator-guide.md)
- **Build history:** [Wave 2 foundations](docs/wave-2-foundations.md) · [Wave 3 reports and keyword search](docs/wave-3-reports-and-keyword.md) · [Wave 4 background matching](docs/wave-4-background-matching.md) · [Wave 5 ranked matches](docs/wave-5-ranked-matches.md) · [Wave 6 claims and staff](docs/wave-6-claims-and-staff.md)
- **Viva:** [Viva guide](docs/viva-guide.md) · [Local demo](docs/demo-environment.md) · [Rewards walkthrough](docs/rewards-viva-walkthrough.md)
- **Still to do with people:** [User study kit](docs/user-study-kit.md) · [Translation review](docs/translation-review.md)
