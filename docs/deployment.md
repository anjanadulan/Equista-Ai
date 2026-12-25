# Deployment

How to release the app, the database changes and the matching Worker, and how to go back.

**Migrations `0014_ownership_proof.sql`, `0015_matching_and_search.sql` and `0016_custody_and_reminders.sql` have not been applied to any real database.** Neither have the later files in `db/migrations`, such as `0017_instant_approval.sql` and `0018_listing_checks.sql`. They have only run in the automated tests and in the local demo, both on an in-memory PostgreSQL (PGlite). The steps below have been written from the code and have not been rehearsed on a Neon branch. Do step 2 first.

## Release order

1. **Check the settings** of the target environment. Look at names only and never print the values.

   | Variable | Where | If it is missing |
   | --- | --- | --- |
   | `CLAIM_EVIDENCE_KEYS` | App | Nobody can claim an item or save hidden details |
   | `REPORT_PHOTO_SIGNING_SECRET`, `BLOB_READ_WRITE_TOKEN` | App | Photos do not load |
   | `HANDOVER_CODE_KEY` | App | A claim cannot be approved with a handover code |
   | `CRON_SECRET` | App, Production | Both scheduled jobs answer 401 |
   | `JINA_API_KEY` | App and Worker | Matching jobs wait or fail |
   | `OPENAI_API_KEY` | App only, optional | Photo suggestions are hidden, and only our own rules check public texts. Setting it sends public titles and descriptions to OpenAI. Remove it from the Worker. |

2. **Rehearse on a copy.** Create a Neon branch from the live one and pass its direct URL in the shell. A value set in the shell wins over `.env.local`, but check the host name before you press Enter.

   ```sh
   DATABASE_URL_UNPOOLED="<direct URL of the copy>" npm run db:migrate
   ```

   Run the app against the copy and do the checks below. Delete the branch afterwards: it holds real reports.
3. **Make a restore point.** Note the time and create a second branch from the live one that you do not touch.
4. **Apply 0014 and every later migration to the live database** with `npm run db:migrate`, at a quiet hour. They run in one transaction, so either all are applied or none is. The new app needs `0018` to save any report, and `0017` to show any claim. `0017` also switches instant approval on for the existing categories with the slugs `bottles`, `umbrellas` and `stationery`. To start without it, an administrator switches them off under **Item categories** right after. `0015` adds a computed column to the report table and turns on the `pg_trgm` extension. Writes wait while it runs.
5. **Deploy the app** right after. Until then the old app keeps working, but a matched person still sees a clear photo.
6. **Deploy the Worker**: `npx wrangler@4.169.1 deploy --config workers/matching/wrangler.jsonc`. Then remove its `OPENAI_API_KEY` secret.
7. Do the checks.

Never deploy the new app or Worker before the migrations. They call functions that do not exist yet.

If the Worker or the app connects with a login that does not own the schema, check its rights. `0015` passes the rights for its new functions on to logins that already had the older ones. `0014` and `0016` do not: give the app's login access to the two new tables of `0014` and to the new functions of both. The same goes for the table and the functions of `0017`.

## Checks after a release

Use two fictional reports and approved test accounts, then close the reports.

1. `npm run db:migrate` a second time lists no new migration.
2. A found report with a photo and two hidden details can be saved. Its public page shows no photo and no hidden details.
3. The matched person sees a grey blur. Ask for the photo address as a third account: nothing is returned.
4. Claiming the item asks the questions. The custodian sees the answers and a band. The claimant sees no verdict.
5. After approval the claimant sees the clear photo and is told to wait, and the finder is asked to bring the item. The custodian presses **Received at the desk**, and the claimant gets a message to collect it. The handover with the PIN closes the report.
   With a test item in a category that allows it and three hidden details, a first claim with three right answers shows the PIN at once. A second person can still claim it, and the handover is then refused until a custodian has chosen.
6. **Matching status** (administrator menu) has no growing number of failed jobs. Older reports go through the queue again, 25 at a time, without calling Jina. This is normal.
7. Search for `kalu bag` finds a listing with "black" and "bag".
8. The first run of both scheduled jobs answered 200 (Vercel → Observability → Schedules → Cron Jobs → View Logs).

## Going back

**Roll back the app and the Worker, not the database.** Every database function, table and view that the previous code (commit `86fc46f`) names still exists after 0016, checked by comparing the names on an in-memory database. The old code itself has not been run against the new schema.

While the old app runs:

- matched people see clear photos again, so do this only for a serious fault;
- items that have hidden details cannot be claimed. Nothing is lost and claims work again with the new app;
- reports processed by the old Worker are processed again once the new one is back.

Do not edit or delete an applied migration. `db:migrate` compares checksums and will refuse to run. Fix a mistake with a new migration. If data is damaged, restore from the branch made in step 3 and point the app and the Worker at it together.

Vercel's Instant Rollback also brings back the older `vercel.json` schedule and `CRON_SECRET`. On the Hobby plan you can only go back one deployment.

## Scheduled jobs

`vercel.json` registers two jobs. Times are UTC, and Sri Lanka is 5 hours 30 minutes ahead.

| Path | Schedule | Sri Lanka time | What it does |
| --- | --- | --- | --- |
| `/api/cron/retention` | `0 21 * * *` | 02:30 to 03:30 | Closes old reports, reminds owners, deletes expired photos, checks older listings |
| `/api/cron/notifications` | `0 2 * * *` | 07:30 to 08:30 | Sends waiting emails and pushes |

Once a day is the most the free Hobby plan accepts. A more frequent schedule makes the deployment fail. Hobby runs a job at any time within its hour. Pro runs it in the given minute.

Vercel sends a `GET` request to the production deployment only, with `Authorization: Bearer <CRON_SECRET>`. Both routes answer 401 to anything else, also when `CRON_SECRET` is not set. Vercel does not repeat a failed run and may skip one or run it twice.

- **Retention:** a skipped or repeated run does no harm. The next one picks up whatever is waiting.
- **Emails and pushes:** they wait up to three days, so one skipped day or a late start only delays them. After three days they are not sent any more. The inbox still has them. A repeated run sends nothing twice.
- **An email or push that fails** for a temporary reason is tried again in the next run. There is one exception: when the email provider did not answer, we cannot know whether the email went out. It is tried again only within 23 hours, because after 24 hours the provider no longer recognises a repeat. With a daily schedule such an email is lost.

**`CRON_SECRET`**: create it with `node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"` and add it to the Production environment in Vercel without spaces or line breaks. A changed value counts only after the next deployment.

### Send notifications more often

The inbox in the app does not need this job. Emails and pushes do, so with the default schedule they arrive the next morning.

- **Vercel Pro:** change the schedule of `/api/cron/notifications` to `*/5 * * * *` and deploy. `tests/cron-routes.test.mjs` checks for the daily schedule, so change that test as well.
- **Free:** let another scheduler send the same request, for example every five minutes. Save the secret in that service's secret store.

  ```sh
  curl --fail --max-time 60 -H "Authorization: Bearer $CRON_SECRET" https://<your-app>/api/cron/notifications
  ```

Keep the daily job as well. Two runs at once are safe, because each delivery is reserved before it is sent.

Vercel now calls Cron Jobs a legacy feature and plans to move them to Schedules. They still work, and `vercel.json` needs no change today. Sources, read on 25 December 2026: [how they work](https://vercel.com/docs/cron-jobs), [limits per plan](https://vercel.com/docs/cron-jobs/usage-and-pricing), [secret, retries and rollback](https://vercel.com/docs/cron-jobs/manage-cron-jobs).
