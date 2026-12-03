# Wave 4 Background matching and embeddings

For the current Worker setup, use [Wave 5 calibration and verification](wave-5-ranked-matches.md). This page records the self-hosted CLIP setup used in Wave 4.

Report saves commit queue intent in PostgreSQL. The scheduled matching Worker sends due jobs to Cloudflare Queues each minute. The same Worker consumes those messages and calls the separate CLIP service and OpenAI. Keyword search reads the report revision directly and works while processing is queued, delayed, or failed.

## Development setup

1. Use a development Neon branch and run `npm run db:migrate` with its direct connection. Apply the migration before deploying any Wave 4 app or Worker code. The migration queues current open, visible reports. All existing photos start unapproved.
2. Create a PostgreSQL login for the Worker using SQL on that branch. Give it no table privileges or administrative role memberships. Set its password outside scripts and shell history. As the schema owner, grant only the following privileges for the login named `equista_matching_worker`.

   ```sql
   GRANT USAGE ON SCHEMA equista TO equista_matching_worker;
   GRANT EXECUTE ON FUNCTION
     equista.reserve_matching_jobs(),
     equista.release_matching_job(uuid, uuid),
     equista.claim_matching_job(uuid, uuid),
     equista.checkpoint_matching_job(uuid, uuid, text, text),
     equista.matching_photo_eligible(uuid, uuid),
     equista.finish_matching_job(uuid, uuid, text, boolean)
   TO equista_matching_worker;
   ```

3. Build `services/clip` with `docker build -t equista-clip services/clip`. Run the image behind an HTTPS reverse proxy with `CLIP_TOKEN` set to a random secret of at least 32 bytes. Use `GET /health` for readiness. The service loads the pinned OpenAI CLIP ViT-B/32 checkpoint from its image at startup. It needs CPU compute and no database or Blob credentials. Keep the proxy request-body limit at 4 MiB or above and disable request-body logging.
4. In Cloudflare, create `equista-matching-dev` and `equista-matching-dev-dlq` queues in the same jurisdiction. Apply the Worker configuration in `workers/matching/wrangler.jsonc` with Wrangler `4.169.1`. Configure the secrets below for the development Worker, then deploy it using that configuration. Keep the queues, secrets, Worker name, and database separate for each environment.

   | Worker setting | Value |
   | --- | --- |
   | `MATCHING_DATABASE_URL` | Pooled development Neon URL for the restricted Worker login |
   | `CLIP_URL` | HTTPS origin of the CLIP service |
   | `CLIP_TOKEN` | Same secret as the CLIP service |
   | `MATCHING_BLOB_ORIGIN` | HTTPS origin of the same private Vercel Blob store used by the app |
   | `BLOB_READ_WRITE_TOKEN` | Private Blob token used for authenticated reads |
   | `OPENAI_API_KEY` | Server-side OpenAI project key with access to the pinned GPT-5.4 mini snapshot |

   To bootstrap the Worker from the repository root, place the settings in the ignored `workers/matching/.dev.vars` file and run the following commands with the development Cloudflare account selected.

   ```sh
   npx wrangler@4.169.1 queues create equista-matching-dev
   npx wrangler@4.169.1 queues create equista-matching-dev-dlq
   npx wrangler@4.169.1 deploy --config workers/matching/wrangler.jsonc --secrets-file workers/matching/.dev.vars
   ```

The Next.js app requires the existing Wave 2–3 settings. Cloudflare and provider settings belong to the development Worker and CLIP service.

## Processing and recovery

- The owner’s report detail shows processing status. Administrators review failed jobs and replay eligible revisions at `/workspace/admin/matching`. Replay resets the attempt budget, changes the attempt token, preserves cached stages, and records the administrator in the database audit trail.
- Temporary provider errors wait 1, 5, then 15 minutes between attempts. A stopped consumer loses its lease after three minutes. Repeated delivery failures go to the Cloudflare dead-letter queue. The scheduled dispatcher recovers undispatched or lost jobs from PostgreSQL even if the queue delivery fails. Watch for recurring safe failure codes, failed jobs, and aging queued jobs. Check the queue and dead-letter queue metrics during triage.
- A photo stays private when approved. The Worker fetches its normalized bytes and sends them only to the self-hosted CLIP service. Text inference and GPT receive vocabulary-controlled input. The GPT result is tied to the revision, model snapshot, and attribute schema version.

## Verify the development deployment

1. Run `npm run test:wave4` and `python -B -m unittest discover -s services/clip`. The Node suite uses embedded PostgreSQL with pgvector and mocked inference providers. The Python suite exercises the HTTP contract with a fake model.
2. Submit synthetic reports with no photo, an unapproved photo, and an approved item-only photo. After processing, verify one text vector per report and one image vector for the approved revision. Check the admin status and confirm the other two reports have no image vector.
3. Use a development Worker with its CLIP service unavailable. Submit and keyword-search a new report. Confirm the job is retryable. Restore CLIP and confirm completion. Repeat with GPT unavailable and confirm the text vector survives replay without duplication.
4. Edit or withdraw photo approval while the Worker is processing a report. Confirm the replacement revision is the only one eligible for current matching. Verify that a reporter cannot open the admin jobs page or trigger replay.

The live checks require a configured development Worker and running CLIP service.
