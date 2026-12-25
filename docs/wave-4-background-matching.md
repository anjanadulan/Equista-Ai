# Wave 4 Background matching and embeddings

For the current Worker setup, use [Wave 5 calibration and verification](wave-5-ranked-matches.md). This page records the Wave 4 setup. The historical CLIP service was removed in favour of Jina and lives in git history, so the steps below that mention it no longer apply. Since migration 0015 the Worker calls no OpenAI model either: it reads colours, materials and item types with the word lists in `lib/language`. **The Worker no longer needs `OPENAI_API_KEY`**; delete that secret from it.

Report saves commit queue intent in PostgreSQL. The scheduled matching Worker sends due jobs to Cloudflare Queues each minute. The same Worker consumes those messages and calls its embedding provider. Wave 4 also called OpenAI. In Wave 4 that provider was the separate CLIP service. Keyword search reads the report revision directly and works while processing is queued, delayed, or failed.

## Development setup

1. Use a development Neon branch and run `npm run db:migrate` with its direct connection. Apply the migration before deploying any Wave 4 app or Worker code. The migration queues current open, visible reports. All existing photos start unapproved.
2. Create a PostgreSQL login for the Worker using SQL on that branch. Give it no table privileges or administrative role memberships. Set its password outside scripts and shell history. As the schema owner, grant only the following privileges for the login named `equista_matching_worker`.

   ```sql
   GRANT USAGE ON SCHEMA equista TO equista_matching_worker;
   GRANT EXECUTE ON FUNCTION
     equista.queue_outdated_matching(), -- since migration 0015
     equista.reserve_matching_jobs(),
     equista.release_matching_job(uuid, uuid),
     equista.claim_matching_job(uuid, uuid),
     equista.checkpoint_matching_job(uuid, uuid, text, text),
     equista.matching_photo_eligible(uuid, uuid),
     equista.finish_matching_job(uuid, uuid, text, boolean)
   TO equista_matching_worker;
   ```

3. Skip the self-hosted CLIP service. It was removed in favour of Jina and is kept only in git history. The current Worker needs `JINA_API_KEY` instead; see [Wave 5](wave-5-ranked-matches.md).
4. In Cloudflare, create `equista-matching-dev` and `equista-matching-dev-dlq` queues in the same jurisdiction. Apply the Worker configuration in `workers/matching/wrangler.jsonc` with Wrangler `4.169.1`. Configure the secrets below for the development Worker, then deploy it using that configuration. Keep the queues, secrets, Worker name, and database separate for each environment.

   | Worker setting | Value |
   | --- | --- |
   | `MATCHING_DATABASE_URL` | Pooled development Neon URL for the restricted Worker login |
   | `MATCHING_BLOB_ORIGIN` | HTTPS origin of the same private Vercel Blob store used by the app |
   | `BLOB_READ_WRITE_TOKEN` | Private Blob token used for authenticated reads |
   | `JINA_API_KEY` | Server-side Jina key. The only model provider the Worker calls. |

   To bootstrap the Worker from the repository root, place the settings in the ignored `workers/matching/.dev.vars` file and run the following commands with the development Cloudflare account selected.

   ```sh
   npx wrangler@4.169.1 queues create equista-matching-dev
   npx wrangler@4.169.1 queues create equista-matching-dev-dlq
   npx wrangler@4.169.1 deploy --config workers/matching/wrangler.jsonc --secrets-file workers/matching/.dev.vars
   ```

The Next.js app requires the existing Wave 2–3 settings. Cloudflare and provider settings belong to the development Worker.

## Processing and recovery

- The owner’s report detail shows processing status. Administrators review failed jobs and replay eligible revisions at `/workspace/admin/matching`. Replay resets the attempt budget, changes the attempt token, preserves cached stages, and records the administrator in the database audit trail.
- Temporary provider errors wait 1, 5, then 15 minutes between attempts. A stopped consumer loses its lease after three minutes. Repeated delivery failures go to the Cloudflare dead-letter queue. The scheduled dispatcher recovers undispatched or lost jobs from PostgreSQL even if the queue delivery fails. Watch for recurring safe failure codes, failed jobs, and aging queued jobs. Check the queue and dead-letter queue metrics during triage.
- A photo stays private when approved. In Wave 4 the Worker fetched its normalized bytes and sent them only to the self-hosted CLIP service, which has since been removed. Jina receives the public title and summary after contact details and ID numbers are removed. Attributes are read on our own server and are tied to the revision and the attribute schema version.

## Verify the development deployment

1. Run `node --test tests/wave-four*.test.mjs`. The Node suite uses embedded PostgreSQL with pgvector and mocked inference providers.
2. Submit synthetic reports with no photo, an unapproved photo, and an approved item-only photo. After processing, verify one text vector per report and one image vector for the approved revision. Check the admin status and confirm the other two reports have no image vector.
3. Use a development Worker with its embedding provider unavailable. Submit and keyword-search a new report. Confirm the job is retryable. Restore the provider and confirm completion. Replay it and confirm the text vector is not duplicated.
4. Edit or withdraw photo approval while the Worker is processing a report. Confirm the replacement revision is the only one eligible for current matching. Verify that a reporter cannot open the admin jobs page or trigger replay.

The live checks require a configured development Worker and its inference providers.
