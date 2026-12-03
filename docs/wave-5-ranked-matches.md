# Wave 5 ranked matches and inbox

Each successful matching job compares its current revision with completed opposite-type reports in the same category. A calibrated image and text evidence score determines eligibility. Eligible pairs are ranked using 40% image similarity, 30% text similarity, 20% campus zone, and 10% event time. Missing signals have their weight redistributed. The time contribution decreases linearly over seven days. Candidates show each stored ranking contribution as score points.

The matching Worker uses Jina’s `jina-embeddings-v5-omni-nano` model with the `text-matching` task and 512 normalized dimensions. Only approved vocabulary terms and separately opted-in item photos go to Jina. The Worker sends photo bytes from private Blob storage. It checks consent again after reading the photo. Existing self-hosted CLIP consent stays attached to the previous model. Reporters can opt in to Jina while editing a report.

## Calibrate before rollout

Set `JINA_API_KEY` in the ignored `.env.local` file and run `npm run --silent eval:ranking` to reproduce the calibration. The runner uses the production provider and SQL scorer in an in-memory database. It sends synthetic inputs only. It uses nine validation items from the keyword sample, with six paired queries, three no-match queries, and separately rendered lost and found views. It scores each validation query with and without images and selects the pair-level F0.5 operating point. It uses the lower boundary of that point's score interval while preserving all validation decisions at six-decimal precision. The backpack smoke pair checks both conditions after the cutoff is selected.

The images in `evaluation/ranking-photos` were rendered in Blender 5.1 with `evaluation/render-ranking-photos.py`. Two images of the same item vary camera angle and background. Wave 7 evaluates retrieval on a held-out split and records pilot-quality limitations.

The live validation run froze the evidence cutoff at **0.988999** for `combined-v1` with pooled pair-level F0.5 of 0.833. Validation input SHA-256 is `7b7ba8cbcde941c9cc9953b093051a8c2350d099bd7ee36037e0a2995a19e966`.

| Condition | Hit@5 | Mean reciprocal rank | No-match queries with suggestions | Backpack evidence |
| --- | ---: | ---: | ---: | ---: |
| With images | 4/6 | 0.667 | 0/3 | 0.989405 |
| Text only | 4/6 | 0.667 | 0/3 | 1.000000 |

## Deploy to development

1. Pause the old matching Worker and drain in-flight completions before migrating. Apply the Jina and candidate migrations with `npm run db:migrate`. Job intent for open, visible revisions is backfilled for Jina. Old CLIP vectors and job provenance are retained.
2. Deploy the updated Worker with the existing queue configuration and restricted database grants. Set `JINA_API_KEY`, `OPENAI_API_KEY`, `MATCHING_DATABASE_URL`, `MATCHING_BLOB_ORIGIN`, and `BLOB_READ_WRITE_TOKEN` as Worker secrets. The separate CLIP service is historical once this Worker takes over. Deploy the updated app with its existing Wave 2–3 settings.
3. Watch job state and error counts at `/workspace/admin/matching`. A Jina outage leaves report submission and keyword search available. Replay through the existing admin flow after resolving the failure.

## Verify the reporter flow

1. In two Reporter accounts, create opposite-type backpack reports in Bags with nearby event times. Try the text-only pair and an opted-in photo pair. When processing finishes, refresh each report. Inspect rank, stored factors, and safe listing fields. Check that the third account cannot open the suggestion URL.
2. Open an alert from one inbox and mark it read explicitly from the other. Check unread counts and reload to confirm persistence. Replay or reprocess the same revision pair. Each recipient should still have one alert.
3. Edit or close one report and refresh the other account. The old suggestion and alert should disappear, and the old deep link should be unavailable. For hide and restore, the same eligible revision can reappear with its existing read state.

`npm run test:wave5` uses isolated PostgreSQL and mocked provider calls. `npm run test:wave4` covers retry and recovery behavior.
