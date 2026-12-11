# Wave 3 reporting and keyword baseline

## Development setup

Use a development Neon branch and verified campus test accounts. Set the database and Auth variables from the README. Run `npm run db:migrate` and `npm run db:seed`. Create a private Vercel Blob store for the development environment and set `BLOB_READ_WRITE_TOKEN` and `REPORT_PHOTO_SIGNING_SECRET`. Generate the signing secret with `node -e "console.log(require('node:crypto').randomBytes(32).toString('base64url'))"` and save it in the server environment. Text-only reports require only Neon.

## Reporter walkthrough

1. As Reporter A, create a Lost report without a photo and a Found report with a JPEG, PNG, or WebP photo up to 4 MiB and 20 megapixels. Reload My Reports and open both. The photo should still load after signing out and back in.
2. Try a malformed image and a valid image whose MIME type misrepresents its format. Both should show a photo error. Edit the Found report and verify that keeping, replacing, and removing its photo each produces the expected preview. Open the same report in two tabs and save an edit from each. The second stale save should be rejected.
3. As Reporter B in a separate browser profile, find Reporter A’s open report by keyword, category, zone, and type. The safe listing should show the public title and summary, approximate zone, and campus date. Search for a distinctive word used only in the private details. It should return no result for the report.
4. As Reporter B, open Reporter A’s owner detail and edit URLs and the exact resource and grant URLs from A’s photo request. Each private resource should be unavailable. Repeat the photo request while signed out. As A, reuse the grant after five minutes and after changing the photo revision. It should fail in both cases. Reload A’s owner page to request fresh access.
5. As A, close one report and cancel the other. Both remain in My Reports with their terminal statuses. They disappear from search, recently found, and the direct listing URL. The owner still has access to private report details.

`npm run test:wave3` exercises server-side validation, image normalization, grant isolation, and report and search SQL. Run the two-account walkthrough on a configured instance to verify Neon sessions and real Blob delivery. Live claims, matching, and staff workflows are covered in later waves.

## Keyword baseline

Use a clean development database with the migrations and taxonomy seed applied. Keep the reports table empty. The runner uses one rollback transaction and a savepoint for each split so another split's found reports cannot enter its candidate pool. It leaves no evaluation rows.

```sh
npm run --silent eval:keyword
```

The committed [sample](../evaluation/keyword-items.json) contains 27 synthetic items. Each record fixes a physical item ID and split before pairing, with a Lost description, fixed keywords and an optional independent Found description. Every split has three categories, two paired lookalikes per category, and one lost-only item per category. The sample has no photos. It establishes a text baseline for later comparison.

The runner calls the same PostgreSQL function as campus search with the query’s category and the Found type. It ranks the whole eligible split corpus with English full-text search, weighting title above summary and breaking ties by event time and report ID. Each paired query has one correct Found result by physical ID. A missing correct result contributes zero to Hit@5 and mean reciprocal rank. The false-suggestion rate counts lost-only queries with at least one returned candidate. Output includes split counts and candidate IDs in rank order. Run twice on the same PostgreSQL version and compare the JSON outputs. Keep the input version and PostgreSQL version with any reported metrics.

The first recorded run used isolated PostgreSQL 19.0. Two runs returned identical candidate orders and metrics.

| Split | Paired queries | Lost-only queries | Hit@5 | Mean reciprocal rank | False-suggestion rate |
| --- | ---: | ---: | ---: | ---: | ---: |
| Train | 6 | 3 | 1.000 | 1.000 | 0.667 |
| Validation | 6 | 3 | 1.000 | 1.000 | 0.333 |
| Test | 6 | 3 | 0.833 | 0.833 | 0.667 |

## Photo recovery

An unsuccessful report save can leave a private upload without a revision reference if the application loses the connection before it learns whether the transaction committed. To reconcile, inspect the development or deployment environment’s private `reports/` prefix and compare the candidate pathname with `equista.report_photos.object_key` across **all** revisions on the corresponding database. Before removing an unreferenced entry, confirm the request has finished and repeat the lookup. Retained historical photos can share object keys and remain private.
