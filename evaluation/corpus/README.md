# Physical-item evaluation corpus

Tooling for the real-item held-out set described in [the evaluation protocol](../../docs/evaluation-corpus-protocol.md). The students collect the photos and descriptions by hand. These scripts check the collection, prepare the photos, capture the provider vectors and run the existing held-out harness on the result.

**Nothing in this folder is real data.** `manifest.example.json` and `collection-sheet.csv` hold synthetic placeholder rows that the validator accepts with warnings only. Real manifests, photos and vector captures live in `private/`, which is git-ignored (see `.gitignore`). Do not commit them.

## Files

| File | Purpose |
| --- | --- |
| `manifest.example.json` | Template in JSON form. Three splits, four items each, lookalikes included. |
| `collection-sheet.csv` | The same rows as one row per view, for spreadsheets. Delete the example rows before you start. |
| `manifest.mjs` | Shared loader. Reads JSON or CSV into one shape and reads prepared-photo indexes. |
| `validate.mjs` | Checks the manifest and prints split and category tables. |
| `prepare-photos.mjs` | Writes WebP copies with all metadata removed, plus SHA-256 fingerprints. Never edits originals. |
| `capture-jina.mjs` | Captures Jina vectors into the cache format that `wave7-heldout.mjs --cache` reads. Supports `--dry-run`. |
| `load.mjs` | Joins a validated manifest to prepared photos for the harness. |

## Manifest format

Use one item per physical object. Each item has one or two **views**. A Lost view and a Found view make a paired item. A Lost view alone is a no-match query. A Found view alone is a distractor.

Item fields:

| Field | Rule |
| --- | --- |
| `item_group` | Unique id, 2–40 characters: lowercase letters, digits, hyphens. Keep it free of names and registration numbers. |
| `split` | `train`, `validation` or `test`. Fixed once assigned (see the protocol). |
| `category` | One of `bottles`, `electronics`, `umbrellas`, `bags`, `stationery`. These match the seeded taxonomy in `db/admin.mjs`. |
| `lookalike_of` | `null`, or the `item_group` of a different item in the **same split and category** that this one resembles. |
| `consent_recorded` | Must be `true`. |
| `privacy_checked` | Must be `true` after you have checked every photo for faces, ID documents, name tags, screens and documents. |
| `views` | One or two objects, with at most one `Lost` and one `Found`. |

View fields:

| Field | Rule |
| --- | --- |
| `kind` | `Lost` or `Found`. |
| `title` | 1–90 characters. |
| `summary` | 1–240 characters. |
| `keywords` | Optional, up to 120 characters. Used by the keyword baseline as the search text. If omitted, the title is used. |
| `zone` | One of `library`, `atrium`, `canteen`, `lab`, `garden`. |
| `event_at` | ISO 8601 with an explicit offset, e.g. `2026-11-03T10:15:00+05:30`. Use the real event time. |
| `author_id` | Pseudonym, 2–32 letters, digits, `_` or `-`. Use one id per person. Never a name, email or student number. |
| `photo` | Relative path inside this folder, e.g. `private/photos/cb-001-lost.jpg`, or `null`. Files must be JPEG, PNG or WebP. |

In CSV, `lookalike_of`, `keywords` and `photo` may be empty. Item-level columns must match on every row of an item.

## What the validator checks

Errors stop the run. Warnings print but pass unless you use `--strict`.

Errors:

- Schema: field names, types, enums, lengths, zone and category names, offset timestamps, pseudonymous author ids.
- Consent and privacy gates: `consent_recorded` and `privacy_checked` must both be `true`.
- Leakage across splits: an item listed in two splits, a `lookalike_of` that points into another split or category, the same photo bytes under two items, or an identical description copied across splits.
- Photos: missing files, files that are not JPEG, PNG or WebP (checked by magic bytes, not extension), and absolute or `..` paths.
- Text: a title or summary that the production scrubber would redact (links, contact details, ID-like numbers) must be rewritten.
- Per split: at least one paired item and at least one no-match query.
- Per category present in a split: at least 2 lookalikes.

Warnings:

- Fewer than 150 items in total (the proposal target).
- A category with no items in some split.
- A paired item with fewer than 2 photos.
- The same author for the Lost and Found descriptions of one item. Use two people.
- Identical descriptions within one split, or identical photos on both views of one item.
- Validation without enough photo-backed pairs to calibrate image thresholds.

## Commands

Run from the repository root. Paths are examples.

```sh
node evaluation/corpus/validate.mjs evaluation/corpus/private/manifest.json --strict
node evaluation/corpus/prepare-photos.mjs evaluation/corpus/private/manifest.json evaluation/corpus/private/prepared
node evaluation/corpus/capture-jina.mjs evaluation/corpus/private/manifest.json --photos evaluation/corpus/private/prepared --dry-run
node evaluation/corpus/capture-jina.mjs evaluation/corpus/private/manifest.json --photos evaluation/corpus/private/prepared --key-file evaluation/corpus/private/jina.key --out evaluation/corpus/private/vectors.json
node evaluation/wave7-heldout.mjs --corpus evaluation/corpus/private/manifest.json --photos evaluation/corpus/private/prepared --calibrate > evaluation/corpus/private/calibration.json
node evaluation/wave7-heldout.mjs --corpus evaluation/corpus/private/manifest.json --photos evaluation/corpus/private/prepared --frozen evaluation/corpus/private/calibration.json --cache evaluation/corpus/private/vectors.json
```

Notes:

- `capture-jina` reads its key only from `--key-file <path>` or the `JINA_API_KEY` environment variable. It never reads `.env` files. `--dry-run` makes no network calls and needs no key. Pass `--usd-per-million-tokens` (and `--image-tokens-per-photo`) to include a cost estimate. The script does not know the current price.
- Requests are batched (16 texts, 4 photos by default; `--batch-text` and `--batch-image` change this). HTTP 429 and 5xx responses retry with exponential backoff, honouring `Retry-After`.
- `--calibrate` tunes the thresholds on the validation split only. The later run with `--frozen` refuses to continue if the validation calibration differs from the saved file. Test vectors are loaded only after that check passes.
- The corpus run uses the validation-selected weights to rescore combined ranking from the stored factors. The production SQL weights are checked as a mirror of the JavaScript scorer and reported as `productionSqlWeights`. The migration is not changed.
- Without `--cache`, the harness uses the deterministic offline controls, not Jina. Label such results accordingly.

## Outputs

- `prepared/fingerprints.json` lists every view with its source hash, output file and output hash. The harness re-hashes both before using a photo, so editing a source requires re-running `prepare-photos`.
- `vectors.json` holds vectors keyed by `text:<sha256 of scrubbed text>` and `image:<sha256 of prepared WebP bytes>`. It contains no descriptions or photos. It still derives from private data, so keep it in `private/`.

## Tests

`node --test tests/evaluation-corpus.test.mjs` generates a small three-split corpus with real images. It covers leakage, consent, same-author warnings, CSV parsing, metadata stripping, determinism, the dry-run no-network guarantee, batched capture with 429 retry, the capture-to-harness chain and the frozen-calibration check.
