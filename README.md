# EquistaAI

EquistaAI is a Next.js campus lost-and-found app. Neon Auth manages identity and sessions. PostgreSQL manages roles and workflow data.

## Use the campus workspace

Open `/workspace` for the role-specific dashboard, `/workspace/search` to find an item, and `/workspace/reports/new` to file a report. Signed-out requests continue through campus verification. Legacy `/demo` bookmarks redirect to the same destination for GET and HEAD only; they do not forward writes. The application uses the signed-in account and database. It does not create sample reports or supply shared accounts when services are missing.

## Configure identity and storage

Install dependencies with `npm ci`. Use Node.js 24 or later for the database scripts.

Set these variables in the ignored `.env.local` file or the process environment.

| Variable | Use |
| --- | --- |
| `DATABASE_URL` | Pooled Neon connection for the Next.js server |
| `DATABASE_URL_UNPOOLED` | Direct connection for migrations, fixtures, and database verification |
| `NEON_AUTH_BASE_URL` | Managed Neon Auth URL for the same database |
| `NEON_AUTH_COOKIE_SECRET` | Random secret, at least 32 characters |

For development, point both database URLs and the Auth URL at the same development branch. Use the Neon profile linked to EquistaAI if you need to pull connection settings. On the same Neon Auth configuration, enable email/password, require verification, select verification codes, send the code on signup, and sign in after verification.

```sh
npm run db:migrate
npm run db:seed
```

Migrations run transactionally and check the checksum of applied SQL. The default seed creates only categories and campus zones, not accounts, reports or rewards. Do not run database verification/fixture scripts against production.

### First administrator (operator only)

On a new target, the approved administrator must first register with their own staff `@nibm.lk` email, verify it, and open the workspace to create their Reporter profile. A trusted database operator then supplies the direct connection in `DATABASE_URL_UNPOOLED`, independently confirms its exact hostname in `EQUISTA_BOOTSTRAP_DATABASE_HOST`, and sets `EQUISTA_FIRST_ADMIN_EMAIL` to that verified staff address. In that operator process only, run `npm run db:bootstrap-admin`. The command does not auto-load `.env.local`, create an identity, or insert fictional reports. It runs transactionally and refuses to run again once any administrator has existed. Later grants belong in **Staff roles**; clear the one-time operator settings afterwards.

See [the staging checklist](docs/equista-staging-runbook.md) before enabling hosted operation. Local build/test success is not deployment, provider-backed accuracy evidence or institutional sign-off.

## Walk through the campus account flow

On a running EquistaAI instance, start at `/workspace/register`. Register a real `@student.nibm.lk` or `@nibm.lk` mailbox, enter the emailed code, and sign in. New accounts start as Reporters. Open `/account` to edit the display name and sign out.

**Optional disposable staging fixture only:** To set up four role-specific testers and a fictional paired report, set `EQUISTA_ALLOW_FIXTURES=disposable` and `EQUISTA_FIXTURE_DATABASE_HOST` to the dedicated disposable database hostname. The command refuses production runtime flags. First have each tester register and verify their own campus email. Set these variables to the four verified addresses, then run `npm run db:seed -- --accounts`.

| Variable | Test role |
| --- | --- |
| `SEED_REPORTER_EMAIL` | Reporter who owns the sample lost report |
| `SEED_FINDER_EMAIL` | Reporter who owns the sample found report |
| `SEED_CUSTODIAN_EMAIL` | Custodian |
| `SEED_ADMINISTRATOR_EMAIL` | Administrator |

1. Signed out, open `/workspace/reports/new`, `/workspace/review`, `/workspace/admin/audit`, and `/account`. Each redirects to sign-in and preserves the destination.
2. Sign in as Reporter. Confirm the saved destination opens when permitted. Direct visits to `/workspace/review` and `/workspace/admin/audit` show Access restricted.
3. Sign in separately as Custodian and Administrator. Confirm only the pages for that account’s role open. Edit the display name, reload, then sign out and repeat a protected visit.
4. Repeat account registration and sign-in with keyboard navigation at mobile and desktop widths.

## Set up Wave 3

Run `npm run db:migrate` and `npm run db:seed` against the development branch. My Reports, campus search, listing details, and the reporter dashboard use PostgreSQL. The reporter form accepts text-only reports with the Neon settings above.

For uploads, link a **private** Vercel Blob store and set `BLOB_READ_WRITE_TOKEN` in the server environment. Set `REPORT_PHOTO_SIGNING_SECRET` to an independent random secret of at least 32 bytes. Keep both values out of client environment variables.

Run `npm run test:wave3` for the Wave 3 checks and `npm run eval:keyword` for the baseline on a development branch with no reports. See [Wave 3 verification and keyword evaluation](docs/wave-3-reports-and-keyword.md) for the two-account walkthrough, sample data, and recovery procedure.

## Set up Wave 4

Run `npm run test:wave4` for isolated database and Worker checks. The historical CLIP service was removed in favour of Jina and lives in git history. See [Wave 4 setup and recovery](docs/wave-4-background-matching.md) for the development Worker, inference service, and live verification.

## Set up Wave 5

Run `npm run test:wave5` for isolated ranking, inbox, and Jina provider checks. See [Wave 5 calibration and verification](docs/wave-5-ranked-matches.md) for the Jina cutover, ranking evaluation, and two-account walkthrough.

## Set up Wave 6

Apply the Wave 6 migration on a development branch and configure the server-only `CLAIM_EVIDENCE_KEYS` keyring. Run `npm run test:wave6` for isolated SQL and encryption checks. See [Wave 6 setup and verification](docs/wave-6-claims-and-staff.md) for key generation, the two-session concurrency test, and the return walkthrough.

[Workflow rules and evaluation protocol](docs/wave-2-foundations.md)

## Adding components

```sh
npx shadcn@latest add button
```

```tsx
import { Button } from "@/components/ui/button"
```
