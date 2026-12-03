# Wave 7: retrieval evaluation

**Local result (2026-12-09):** On this small held-out corpus, keyword search found 5 of 6 paired items; the combined offline control found 1 of 6. The production SQL scorer's local warm p95 at 5,000 reports was 82.67 ms. Neither result establishes production AI accuracy or staging performance. No external model calls, database connections, secrets or user data were used.

## Reproduce

From the repository root with installed dependencies (Node 24.13.1 on the recorded run):

```sh
node evaluation/wave7-heldout.mjs
node evaluation/wave7-latency.mjs
node --test tests/wave-seven-evaluation.test.mjs tests/wave-four-worker.test.mjs tests/wave-four-db.test.mjs tests/wave-five-db.test.mjs tests/wave-five-calibration.test.mjs tests/wave-five-jina.test.mjs
```

The first command prints the per-query rankings and input fingerprints. The second prints every latency sample; do not run benchmarks alongside builds if comparing machines. Both tools create and close an isolated PGlite database in memory and apply the repository's migrations. Neither accepts a database URL or loads an environment file. The [recorded per-query results](../evaluation/wave7-heldout-observed.json) can be compared with a fresh run.

## Same-query ranking comparison

The original [keyword fixtures](../evaluation/keyword-items.json) group 27 physical items into 9 training, 9 validation and 9 test groups. Training groups are not used. Each evaluated split has six lost/found pairs and three unpaired lost items. Each of three categories contains two lookalike found items. No physical group appears on both sides of the validation/test partition; SQL candidate pools are rolled back between partitions. Each lost/found view of an item stays in its one partition.

The offline encoders deliberately **do not represent Jina**. Text features count only the same approved words the production worker is allowed to send. Image features are extracted from synthetic WebP pixels (coarse spatial color and foreground), not IDs, filenames or text labels. The two views differ in angle, scale, position and background; these are small rendered silhouettes, not independent real-world photographs. Both validation and test use the same synthetic renderer and encoders.

The keyword row calls the production `search_listings` SQL function. Other rows use the real `score_matching_pairs` factors and current candidate filters with these surrogate 512-dimensional vectors. The production filter is open, visible, opposite report kind, same category, current completed job. Production combined weights are image 40%, text 30%, zone 20%, time 10%; missing weights are redistributed. Equal scores use report UUID as a stable tie-breaker. Context affects rank, never eligibility.

Control thresholds maximize validation-only pair-level F0.5 (precision weighted), then freeze before loading test groups: **text 0.971941, image 0.959606, combined 0.964437**. Combined pools validation with/without query photos; the same combined cutoff applies to its held-out ablations. These are evaluation-only, not changes to the app's frozen Jina cutoff of **0.988999**.

| Held-out mode | Hit@5 | MRR | No-match queries with a suggestion |
| --- | ---: | ---: | ---: |
| Keyword | 5/6 (83%) | 0.833 | 2/3 |
| Text control alone | 2/6 (33%) | 0.333 | 1/3 |
| Image control alone | 4/6 (67%) | 0.667 | 1/3 |
| Combined with zone/time | 1/6 (17%) | 0.167 | 0/3 |
| Combined without zone/time | 1/6 (17%) | 0.167 | 0/3 |
| Missing query photo: combined with zone/time | 2/6 (33%) | 0.333 | 1/3 |
| Missing query photo: combined without zone/time | 2/6 (33%) | 0.333 | 1/3 |
| Missing query photo: image-only | 0/6 | 0 | 0/3 |

MRR assigns zero to misses; the false-suggestion rate uses only the three no-match queries. Hit@5 is easy on a corpus with only two possible candidates per category. All true hits in this run ranked first. The combined control returned a wrong bag for the paired query `bg07` while getting `bg08` right: **0/3 for unpaired queries does not mean there were no wrong suggestions**. Keyword suggested a flask for the unpaired travel bottle and two umbrellas for the unpaired transparent umbrella. Do not change deployed weights or select a winner based on this set.

For the missing-photo check the runner deletes the lost report's image embedding **and** photo row, leaves candidates' photos intact, then reruns normal scoring. It checks that no image factor is present and that the image-only SQL produces no rows. For simulated inference failure, every matching job is marked failed and all embeddings removed. All nine held-out keyword queries still return the identical ordered results; no unready predictions are returned.

- Input fixture SHA-256: `c28ac65d29882881774e3509ead587e4272fe16b1d429b1e729f4b1ea46117a9`
- Fixture + ordered approved text and rendered input hashes: `6c65b1a4d1fd18bb8d0d1219438282991fa63f715403651a646b8978ceab1a7d`

### Replay a separately approved provider capture

`node evaluation/wave7-heldout.mjs --cache /path/to/offline-vectors.json` accepts a local, independently obtained capture. The JSON object must have `model: "jina-embeddings-v5-omni-nano:text-matching:512:v1"`, `task: "text-matching"`, and a `vectors` map keyed by `text:<sha256-of-UTF8-approved-text>` or `image:<sha256-of-WebP-bytes>`. The exported `reportsFor` function calls an encoder with exactly these keys and inputs. Every expected vector must contain 512 finite numbers and be nonzero; missing keys fail rather than silently substituting a mock. In replay mode the combined cutoff is the production SQL cutoff, never retuned on test; single-modality ablations still use validation-only thresholds. Validate provider provenance separately. No such capture was supplied or claimed in this result.

## Warm ranking latency

Ordered, cutoff-filtered candidates **including explanations**, from query submission (embeddings already ready) until all qualifying rows return. Timings exclude seeding, inference, network and UI. Every synthetic report has both modalities; 31 dense 512-D vector prototypes, balanced report kinds, 3 categories, 4 zones. Each size uses 12 rotating query sources, one separately reported first query, 6 discarded warmups, then 30 sequential measurements. Percentiles use nearest rank. Sizes are total reports, not candidates.

| Total reports | Eligible-direction same-category peers examined per query* | Suggestions returned | First after seed (ms) | Warm p50 (ms) | Warm p95 (ms) |
| ---: | ---: | ---: | ---: | ---: | ---: |
| 100 | 16–17 | 0–1 | 12.22 | 2.35 | 3.26 |
| 1,000 | 166–167 | 5 | 23.98 | 16.69 | 19.46 |
| 5,000 | 833–834 | 27 | 85.39 | 76.79 | 82.67 |

\* Logical eligible candidates before evidence cutoff, not rows physically read by the query planner. First-after-seed is not a deployed database cold start: the in-memory engine has just written the corpus. Environment: Windows x64, Intel Core i7-11800H, Node 24.13.1, PGlite 0.6.1 (PostgreSQL 19.0 compiled to WASM), pgvector. **Local** warm p95 met the 1,000 ms criterion. Real Neon cold start, network round-trip, concurrency and skewed category sizes need staging measurements.

## Release evidence and remaining gates

The six isolated test files above passed **18 tests** on the recorded run. They exercise queue recovery, retry classification, duplicate delivery, lost leases, revoked photo consent, stale revisions, explanation factors, private match scope, source-photo deletion, held-out split leakage and keyword search during an outage. All tests simulate providers. This is not a claim that all acceptance criteria passed.

Before treating this as a campus-pilot result:

1. Expand to the agreed 150–300 consenting or synthetic physical items, with independently written reports, real variations of view and >5 plausible negatives per category. Freeze item groups and protocol before collecting held-out results.
2. Evaluate the approved production model on that disjoint corpus using the frozen cutoff. Publish accuracy and failures even if combined ranking loses. The [Wave 5 provider-backed results](wave-5-ranked-matches.md) are **validation**, not held-out evaluation.
3. Repeat the latency workload on staging (including separately measured cold starts and concurrency). Neither this run nor the CI smoke test gates deployments.
4. Time unaided reporting, claiming and custodian review on desktop and mobile using the [prespecified Wave 2 acceptance thresholds](wave-2-foundations.md#evaluation-protocol). Synthetic workflow tests cannot establish 90% human task completion. Keep pilot access disabled until the release owner has signed off on workflow/security, consent, and operations.
