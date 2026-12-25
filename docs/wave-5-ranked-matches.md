# Wave 5 ranked matches and inbox

**This page is history.** Migration 0015 replaced the ranker below with `combined-v3` and removed the GPT step. See [how matching works now](match-feedback.md) and [deployment](deployment.md).

The ranker of this wave was **combined-v2**. It blended scrubbed public title and summary embeddings, approved item photos, keyword overlap, stored GPT attributes, location, and chronology. Reporters see confidence bands and explanations drawn from stored factors. [Wave 7 records its validation settings and held-out results](wave-7-evaluation-results.md).

Migration `0006_matching.sql` changes the cache identifier to `jina-embeddings-v5-omni-nano:text-matching:512:v2`, supersedes old jobs, and queues new jobs for open, visible current revisions. Jina still uses the same 512-dimensional symmetric task and photo bytes. The migration carries forward Jina photo consent and current cached image vectors. Text vectors are generated again from public listing fields after pattern-based removal of contact information and ID-like tokens. GPT still receives only approved vocabulary. Existing v1 pairs become visible again if v2 qualifies them, with the same IDs and alert read state. Older CLIP consent stays attached to CLIP.

A cross-category suggestion can open the claim form. The optional linked lost report still follows the claim workflow's same-category rule.

## Historical combined-v1 calibration

Set `JINA_API_KEY` in the ignored `.env.local` file and run `npm run --silent eval:ranking` from a combined-v1 checkout to reproduce the historical calibration. That runner uses the v1 provider inputs and SQL scorer in an in-memory database. It sends synthetic inputs only. It uses nine validation items from the keyword sample, with six paired queries, three no-match queries, and separately rendered lost and found views. It scores each validation query with and without images and selects the pair-level F0.5 operating point. It uses the lower boundary of that point's score interval while preserving all validation decisions at six-decimal precision. The backpack smoke pair checks both conditions after the cutoff is selected.

The images in `evaluation/ranking-photos` were rendered in Blender 5.1 with `evaluation/render-ranking-photos.py`. Two images of the same item vary camera angle and background. Wave 7 evaluates retrieval on a held-out split and records pilot-quality limitations.

The live validation run froze the evidence cutoff at **0.988999** for `combined-v1` with pooled pair-level F0.5 of 0.833. Validation input SHA-256 is `7b7ba8cbcde941c9cc9953b093051a8c2350d099bd7ee36037e0a2995a19e966`.

| Condition | Hit@5 | Mean reciprocal rank | No-match queries with suggestions | Backpack evidence |
| --- | ---: | ---: | ---: | ---: |
| With images | 4/6 | 0.667 | 0/3 | 0.989405 |
| Text only | 4/6 | 0.667 | 0/3 | 1.000000 |

## Historical Wave 5 deployment

1. Pause the old matching Worker and drain in-flight completions before migrating. Apply the Jina and candidate migrations with `npm run db:migrate`. Job intent for open, visible revisions is backfilled for Jina. Old CLIP vectors and job provenance are retained.
2. Deploy the updated Worker with the existing queue configuration and restricted database grants. Set `JINA_API_KEY`, `MATCHING_DATABASE_URL`, `MATCHING_BLOB_ORIGIN`, and `BLOB_READ_WRITE_TOKEN` as Worker secrets. `OPENAI_API_KEY` was needed too until migration 0015. The separate CLIP service is historical once this Worker takes over. Deploy the updated app with its existing Wave 2–3 settings.
3. Watch job state and error counts at `/workspace/admin/matching`. A Jina outage leaves report submission and keyword search available. Replay through the existing admin flow after resolving the failure.

## Verify the reporter flow

1. In two Reporter accounts, create opposite-type backpack reports in Bags with nearby event times. Try the text-only pair and an opted-in photo pair. When processing finishes, refresh each report. Inspect rank, stored factors, and safe listing fields. Check that the third account cannot open the suggestion URL.
2. Open an alert from one inbox and mark it read explicitly from the other. Check unread counts and reload to confirm persistence. Replay or reprocess the same revision pair. Each recipient should still have one alert.
3. Edit or close one report and refresh the other account. The old suggestion and alert should disappear, and the old deep link should be unavailable. For hide and restore, the same eligible revision can reappear with its existing read state.

`node --test tests/wave-five*.test.mjs` uses isolated PostgreSQL and mocked provider calls. `node --test tests/wave-four*.test.mjs` covers retry and recovery behavior.
