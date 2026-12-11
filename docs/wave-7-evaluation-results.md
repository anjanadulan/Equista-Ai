# Wave 7 retrieval evaluation

The held-out combined-v2 offline control reached **6/6 Hit@5 with photos** and **4/6 without query photos**. Keyword search reached **5/6**. With photos, combined-v2 suggested a peer for **2/3** unpaired queries, up from **0/3** in combined-v1. Without query photos, combined-v2 made no suggestions for the three unpaired queries. These are results from synthetic controls in an isolated database. Jina, GPT, and Neon were not contacted.

## Reproduce

From the repository root with dependencies installed:

```sh
node evaluation/wave7-heldout.mjs --calibrate
node evaluation/wave7-heldout.mjs
node evaluation/wave7-latency.mjs
node --test tests/wave-four-*.test.mjs tests/wave-five-*.test.mjs tests/wave-seven-evaluation.test.mjs tests/matching-*.test.mjs
npx tsc --noEmit
```

Both evaluation runners apply migrations to an in-memory PGlite database. The calibration command uses validation only. The held-out command verifies the frozen SQL configuration before loading test vectors and prints the per-query rankings and input fingerprints. [Recorded held-out output](../evaluation/wave7-heldout-observed.json)

## Calibration and scoring

The original [keyword fixtures](../evaluation/keyword-items.json) group 27 physical items into 9 training, 9 validation, and 9 test groups. Training was unused. Validation and test each have six lost/found pairs and three unpaired lost reports. Each of three categories has two lookalike found reports. The SQL candidate pools are rolled back between splits.

The scorer uses stemmed lexeme Jaccard from the public keyword documents, nonnegative cosine for each embedding modality, exact item and shape agreement, and Jaccard for colours and materials. An attribute field contributes only when both reports supply values for it. Missing signals are reweighted. The evidence score uses only the item signals. Location and chronology affect ordering. Matching still requires current, completed jobs for open and visible reports of opposite kinds and at least one shared embedding modality.

Zone scores are 1 for the same zone, 0.5 for a stored adjacency, and 0 otherwise. Zone pairs are stored once in UUID order and read in either direction. The held-out fixtures have no documented links between zones, so the run seeded none. Chronology decays over 168 hours, with zero time credit when the item was found more than six hours before it was lost. Different categories require lexical Jaccard of at least 0.55 or text cosine of at least 0.85. Their evidence and ranking scores are multiplied by 0.85. The published pair stores all available factors and the category multiplier. The keyword search SQL is unchanged.

The validation grid tested 21 combinations of relative weights. It selected the highest pooled pair-level F0.5 across baseline and query-photo-removed runs. Ties use the declared grid order. The eligibility cutoff is the lowest six-decimal value preserving the selected validation decisions. The selected validation F0.5 was **0.9615**.

| Factor | Base weight |
| --- | ---: |
| Lexical overlap | 38% |
| Text embedding | 20% |
| Image embedding | 16% |
| Item, colour, material, shape | 4% each |
| Location | 5% |
| Time | 5% |

The frozen hybrid eligibility cutoff is **0.468150**. All eligible validation pairs were correct. The upper median of their full ranking scores, **0.649771**, is the inclusive **Strong match** threshold. Other eligible pairs are **Possible match**. The labels are score bands and do not estimate probabilities. Validation selected single-modality control cutoffs of **0.500001** for text and **0.919211** for images. The v1 comparison used offline cutoffs of **0.971941**, **0.959606**, and **0.964437** for text, images, and combined. Its live-provider cutoff was **0.988999**.

The v2 offline text encoder hashes words from the same scrubbed public title and summary the worker embeds. The attribute control deterministically chooses allowed item and shape terms and keeps the observed colours and materials. The photo encoder extracts colour and foreground occupancy from synthetic WebP pixels, with different position, rotation, scale, and background for each view. The encoders receive no pair labels or item IDs. These proxies cannot establish how the hosted models would behave.

## Held-out comparison

Cells report Hit@5, mean reciprocal rank, and the count of unpaired queries with at least one suggestion. Misses contribute zero to MRR. Both versions call production keyword search for the keyword row.

| Mode | v1 Hit@5 | v1 MRR | v1 unpaired | v2 Hit@5 | v2 MRR | v2 unpaired |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Keyword | 5/6 | .833 | 2/3 | 5/6 | .833 | 2/3 |
| Text control alone | 2/6 | .333 | 1/3 | 4/6 | .667 | 2/3 |
| Image control alone | 4/6 | .667 | 1/3 | 4/6 | .667 | 1/3 |
| Combined with zone/time | 1/6 | .167 | 0/3 | 6/6 | 1.000 | 2/3 |
| Combined without zone/time | 1/6 | .167 | 0/3 | 6/6 | 1.000 | 2/3 |
| Missing query photo, combined with zone/time | 2/6 | .333 | 1/3 | 4/6 | .667 | 0/3 |
| Missing query photo, combined without zone/time | 2/6 | .333 | 1/3 | 4/6 | .667 | 0/3 |
| Missing query photo, image-only | 0/6 | .000 | 0/3 | 0/6 | .000 | 0/3 |

All true v2 hits ranked first. The combined score with photos retrieved every paired item, at the cost of more suggestions for unpaired queries. Keyword found one more item than hybrid when the lost report lacked a photo. Hit@5 is forgiving given the small candidate pool. The evaluation changed text inputs and scoring together, so the improvement cannot be attributed to a single signal.

The missing-photo check removes the source photo row and vector and reruns scoring with peer photos intact. It verifies that the image factor is absent and image-only retrieval abstains. An inference outage removes all vectors and marks jobs failed. All nine keyword queries returned the same ordered results, and ranking returned no unready candidates.

- Fixture SHA-256 `c28ac65d29882881774e3509ead587e4272fe16b1d429b1e729f4b1ea46117a9`
- V1 ordered fixture and encoder-input SHA-256 `6c65b1a4d1fd18bb8d0d1219438282991fa63f715403651a646b8978ceab1a7d`
- V2 ordered fixture and encoder-input SHA-256 is recorded in the output JSON.

### Replay an approved provider capture

`node evaluation/wave7-heldout.mjs --cache /path/to/offline-vectors.json` accepts an independent capture with model `jina-embeddings-v5-omni-nano:text-matching:512:v2` and task `text-matching`. Its `vectors` map must contain nonzero, finite 512-dimensional vectors keyed by `text:<sha256-of-UTF8-scrubbed-public-input>` and `image:<sha256-of-WebP-bytes>`. A missing or invalid entry fails. Combined-v2 weights and thresholds stay frozen during replay. The attribute control remains deterministic, so GPT extraction quality would still need separate measurement. No capture was supplied for this run.

## Warm ranking latency

The benchmark measures the local in-memory SQL response with vectors already stored, from query submission until all eligible ordered rows and factors return. It excludes queueing, inference, deployed network, and UI. Each size uses 12 rotating source reports, six discarded warmups, and 30 sequential timed samples. The first query after seeding is reported separately. Percentiles use nearest rank.

The benchmark has three balanced categories, four zones, both modalities, and 31 dense vector prototypes. V2 adds two synthetic zone adjacencies and stored attributes. All rows share wording, so the cross-category gate admits all opposite-kind peers for scoring. The workload deliberately includes a large result set. V1 examined same-category peers and returned fewer rows, so the figures compare the recorded workloads without isolating scorer cost.

| Total reports | V2 opposite-kind peers and rows returned | V2 first query (ms) | V2 warm p50 (ms) | V2 warm p95 (ms) | Recorded v1 warm p95 (ms) |
| ---: | ---: | ---: | ---: | ---: | ---: |
| 100 | 50 | 25.20 | 8.81 | 10.67 | 3.26 |
| 1,000 | 500 | 90.14 | 78.18 | 92.64 | 19.46 |
| 5,000 | 2,500 | 372.06 | 365.12 | 432.86 | 82.67 |

Local v2 warm p95 met the 1,000 ms criterion. The run used Windows x64, Intel Core i7-11800H, Node 24.13.1, and PGlite 0.6.1 with pgvector. Results exclude staging and production latency.

## Remaining pilot checks

1. Build a disjoint dataset of 150–300 consenting or synthetic items with independently written descriptions and more than five plausible negatives per category.
2. Evaluate the frozen configuration with approved Jina vectors and real GPT extraction. The [Wave 5 provider run](wave-5-ranked-matches.md) used v1 validation data.
3. Measure Neon cold starts, network round trips, concurrency, and skewed categories on staging. Populate zone adjacency with campus-verified pairs.
4. Run the unaided reporting, claiming, and custodian workflow against the [Wave 2 acceptance thresholds](wave-2-foundations.md#evaluation-protocol).
