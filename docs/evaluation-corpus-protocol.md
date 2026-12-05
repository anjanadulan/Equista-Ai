# Physical-item evaluation protocol

This guide is for the student team collecting the real-item evaluation set. It turns the [Wave 2 evaluation protocol](wave-2-foundations.md#evaluation-protocol) and the [MVP matching section](mvp.md#evaluation-data-and-comparisons) into steps. The tooling is in [`evaluation/corpus/`](../evaluation/corpus/README.md).

The goal is 150–300 distinct belongings. Each item needs a Lost description, a Found description and two photos, and the set must be split before anyone looks at a model result. Until the set is complete, the held-out results in [wave-7-evaluation-results.md](wave-7-evaluation-results.md) describe synthetic controls only.

## 1. Choose what to collect

- Use **common campus belongings** that are actually lost: water bottles and flasks, backpacks and tote bags, umbrellas, earphones and chargers, pencil cases, notebooks, calculators, USB drives. Each one must fall into a seeded category: `bottles`, `bags`, `umbrellas`, `electronics` or `stationery`.
- Include **lookalike sets**. For each category, pick at least four to six items that look alike. Examples: three matte black bottles, two navy umbrellas, several plain white earbud cases. Lookalikes are what make the evaluation honest, because a ranker that only matches colour will fail on them.
- Use **your own belongings or ones that a consenting volunteer lends**. Do not use anyone else's property without permission, and do not use items that carry personal data (an ID card, a labelled name tag, a phone showing a lock screen).
- Aim for a **spread of states**: clean and new, scuffed, partly covered, with and without stickers. Real found items are rarely photographed on a clean table.

Record each item in the collection sheet ([`collection-sheet.csv`](../evaluation/corpus/collection-sheet.csv)). Delete the example rows first. Give each item a neutral `item_group` such as `cb-014`. Do not put names or registration numbers in ids.

## 2. Photograph each item

Each item gets **two photos**, one for each view:

- **Lost photo**: one angle (for example a three-quarter view), in one lighting condition (for example daylight from a window).
- **Found photo**: a different angle (for example top-down or side-on), in different lighting (for example warm indoor light), on a different background (for example a sheet of paper, not the same desk).

Rules for every photo:

- Only the object is in frame. **No faces, body parts, ID documents, name tags, labels with personal names or numbers, screens showing messages or lock screens, documents, or other people's belongings.** If something unwanted appears, crop it or retake the photo.
- Turn off location tagging. The preparation step removes all metadata, but do not rely on that alone.
- Keep the object sharp and well lit. Avoid heavy filters and editing. Do not crop out the object's distinguishing features.
- Save the originals as JPEG, PNG or WebP. Keep the originals in `evaluation/corpus/private/photos/`.

The proposal asks for 2–3 photos per item. The current manifest holds one photo per view, so each paired item gets two. A third photo is optional, and the harness will not use it. Taking it is still useful for a later format change.

## 3. Write the descriptions (two different people)

The two descriptions of one item must come from **two different people who have not seen each other's text**.

1. **Lost writer** (writer A) looks at the object, or at the Lost photo, and writes the description a student would write when reporting it missing. Title up to 90 characters, summary up to 240. Use the words they would naturally use. Mention colour, material and shape. Do not mention the name of the owner or any identifier.
2. **Found writer** (writer B) is a different person. They look only at the Found photo or the object, never at writer A's text, and write the description a finder would write.
3. Neither writer may write both sides of the same item. Neither may see the other writer's text or the other photo for an item they describe.
4. Give each writer a pseudonymous `author_id`, for example `lost-a07` and `found-b12`. Keep the key that links pseudonym to person offline, with the research lead.
5. Keep writers apart in time. A simple rule works: writer A finishes a batch before writer B sees those items.

Do not write descriptions that repeat the matching words of the other side on purpose. Do not put contact details, links, student or staff numbers, or names in any title or summary. The validator rejects text that the production scrubber would redact.

Timestamps (`event_at`) must be the time of the real or staged event with an explicit offset, for example `+05:30`. Do not adjust times to make matches easier.

## 4. Split by physical item, before looking at results

Assign every `item_group` to exactly one split **before running any validation or held-out command**. Keep the split column fixed afterwards.

- Choose the split in a **recorded, random** way. For example, sort the item ids by the SHA-256 of `"<seed>:<item_group>"` and assign contiguous blocks, with the seed written down before the sort. Save the seed and the resulting split file with the report.
- Stratify by category, so each split contains a similar mix.
- Put **all** records for an item in the same split. The validator fails if an item or a copied description or photo crosses splits.
- Put each item's lookalikes in the **same split and category** and set `lookalike_of`. Each category used in a split needs at least two lookalike items.
- Suggested sizes: validation and test each with at least 40 items, the rest in train. These are guidelines, not thresholds from the proposal. Record what you used.
- `train` is optional for this harness. It is kept for later tuning experiments.

The thresholds are tuned on **validation only**. The test split is used once, after the thresholds are frozen. If you find a problem in the test split, record it and fix it in the same way for all splits. Do not swap items between splits to improve a result.

## 5. Consent

Every participant must sign a consent form before their belongings or descriptions are used. Use this template and adapt the bracketed parts. Keep signed forms offline, not in the repository.

> **Consent to use belongings and descriptions in a campus lost-and-found study**
>
> I agree to take part in a study that tests how well a computer system can match lost and found reports. I will photograph and describe belongings that I own or have been given permission to use, and my photos and short descriptions will be stored in a research dataset under a pseudonymous ID.
>
> I understand that:
> - the photos will be edited to remove metadata before use, and I will not include faces, identity documents, name tags, or other personal information;
> - the photos and descriptions will be sent to an external embedding service, which turns them into numbers for comparison, and that service will process them under its own terms;
> - the results will be reported in aggregate, and no individual will be identified;
> - I can stop at any time, and I can withdraw my data before [date] by contacting [contact name and email]; after that date, aggregate results may already have been published.
>
> Name (optional, kept offline): ____________________   Pseudonymous ID: ____________
> Signature: ____________________   Date: ____________

If anyone does not consent, drop all their items from the manifest and record only the number dropped, not their identity.

## 6. Command sequence

Run from the repository root. Do not use `--env-file` or any `db:*` script: this evaluation never connects to a database.

```sh
# 1. Check the manifest. Fix every error. Use --strict before the final run.
node evaluation/corpus/validate.mjs evaluation/corpus/private/manifest.json --strict

# 2. Strip metadata, resize to a 1024-pixel longest edge, encode WebP and fingerprint.
node evaluation/corpus/prepare-photos.mjs evaluation/corpus/private/manifest.json evaluation/corpus/private/prepared

# 3. Estimate requests and cost with no network calls. Add --usd-per-million-tokens after checking current pricing.
node evaluation/corpus/capture-jina.mjs evaluation/corpus/private/manifest.json --photos evaluation/corpus/private/prepared --dry-run

# 4. Capture Jina vectors. The key comes only from --key-file or JINA_API_KEY.
node evaluation/corpus/capture-jina.mjs evaluation/corpus/private/manifest.json --photos evaluation/corpus/private/prepared --key-file evaluation/corpus/private/jina.key --out evaluation/corpus/private/vectors.json

# 5. Calibrate on validation only, and save the frozen configuration before any test run.
node evaluation/wave7-heldout.mjs --corpus evaluation/corpus/private/manifest.json --photos evaluation/corpus/private/prepared --calibrate > evaluation/corpus/private/calibration.json

# 6. Held-out run on the test split with the captured vectors. This refuses to run if calibration changed.
node evaluation/wave7-heldout.mjs --corpus evaluation/corpus/private/manifest.json --photos evaluation/corpus/private/prepared --frozen evaluation/corpus/private/calibration.json --cache evaluation/corpus/private/vectors.json > evaluation/corpus/private/heldout.json
```

Keep `calibration.json`, `heldout.json`, the split seed, the manifest hash (`manifestSha256` in the output) and the vector capture's `capturedAt` together. They are the evidence trail.

Without `--cache`, step 6 uses the deterministic offline controls. Label such a run as a control, not as a Jina result.

## 7. Reporting the results honestly

Report all of the following, whichever way the results point:

- **Corpus**: number of items per split and category, paired, no-match and lookalike counts, photos per view, and the number of views with no photo. Copy the validator's summary table. Name the excluded items and why (for example, consent withdrawn), but not who they are.
- **Encoder**: Jina capture or offline control, the model string from `vectors.json`, and the capture date.
- **Frozen configuration**: the validation-selected weights, cutoff and strong-match threshold from `calibration.json`. State that the test split was not used for any choice.
- **Retrieval**: Hit@5, mean reciprocal rank and false suggestions on no-match queries, for keyword, text-only, image-only and combined ranking. Give the query count for each group. Use the same cell format as [wave-7-evaluation-results.md](wave-7-evaluation-results.md#held-out-comparison).
- **Missing-photo check**: results for queries without a photo. Image-only ranking must abstain there.
- **Ablation**: combined ranking with and without location and time.
- **Latency and reliability**: the proposal asks for measured p50 and p95 at 100, 1,000 and 5,000 reports. This corpus does not measure it, so say so, or run `evaluation/wave7-latency.mjs` separately.
- **Caveats**: small query counts, a single campus, one photo per view, and the fact that synthetic lookalikes are not a substitute for real ones.

If keyword search wins, say so. The Wave 2 rule is to report combined-ranking results even when the keyword baseline is better. Do not change the split, the weights or the cutoff after seeing the test results. If you want to try a new configuration, record it as a new experiment, validate it on validation only and report both.

A result with a small test split is a pilot signal, not a finding. Put the query counts next to every percentage so readers can judge how much a single query moves the number.
