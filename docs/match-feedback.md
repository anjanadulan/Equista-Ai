# How matching and search work

Migration `0015_matching_and_search.sql` replaced the `combined-v2` ranker with `combined-v3` and added the multilingual search.

## Reading a report

`lib/language/concepts.ts` recognises common campus belongings, colours, materials, shapes and features in English, Sinhala, Tamil and romanised spellings, and maps them to one English term. "kalu bag eka", "කළු බෑගය" and "black bag" all read as black + bag. The words live in `lib/language/vocabulary.ts`. This runs on our own server and calls no model. The worker stores the result as the job's attributes (schema 2) after removing contact details and ID numbers.

## Ranking

`equista.rank_matches(report, use_images)` compares a report with every open report of the other kind.

| Signal | Weight |
| --- | ---: |
| Meaning of the text (embedding) | .35 |
| Photo to photo | .35 |
| Photo to text, when one side has only a photo | .25 |
| Same or related item type | .30 |
| Colour | .30 |
| Material, shape, shared details | .07, .05, .08 |
| Shared words | up to .10 on top |

- The weights are averaged over the signals both reports have, so a missing signal is neutral. Shared words are a bonus and are never needed.
- Contradictions multiply the result down: another item type (.65), another colour (.45), material (.85), shape (.90), or an item found more than two days before it was lost (.75). Colours people mix up, such as gray and black, are not a contradiction.
- A different category costs 5% when both reports name the same kind of item, otherwise 15%.
- Place and time only change the order, 5% each. They cannot create a match.
- A pair needs an evidence score of at least .69 to be shown. It is **Strong** from a ranking score of .79, but only when the signals both reports have add up to a weight of .70. Everything else is **Possible**.

All these numbers are in one place: `equista.match_ranker()` in migration 0015. The text scale, the item and colour weights, their contradictions, the shared-words bonus, the cutoff and the Strong limit were chosen on synthetic texts. Photo, place, time, shape and category numbers were picked by hand and have not been measured. [Evaluation of v3](evaluation-v3.md) has the results and what they do not show. They are not campus accuracy.

To change a number, replace the function in a new migration, change its `version` when old and new scores should be reported separately, and keep `STRONG_MATCH_SCORE` in `lib/matching/model.ts` equal to `strong`. `tests/matching-v3-db.test.mjs` fails when they differ, and `node evaluation/multilingual/run.mjs` reports every result that moved.

The score is not a chance that two items are the same. The app shows the band, the reasons and any contradictions, never the number.

`score_matching_pairs`, `combined_match_weights` and `combined_match_cutoff` are the old `combined-v2` ranker. They stay so that [the recorded evaluation](wave-7-evaluation-results.md) can be repeated.

## Rolling it out

Apply the migration, then deploy the app and the Worker ([order and checks](deployment.md)). The new code sends older reports through the queue again, 25 per batch, before it takes new work. Stored embeddings are reused, so this makes no provider calls. Suggestions keep their id, alerts and feedback. A suggestion keeps its old ranker version until one of its reports is processed again. If it no longer qualifies it disappears, unless someone confirmed it.

## Search

`lib/language/search.ts` turns each searched word or phrase into its spellings in all four languages and passes them to `equista.search_reports`. Typing mistakes are handled twice: against our own word list, and with `pg_trgm` against the listing text, which also covers brands. Listings that match every word come first. A listing that shares only a minor word, such as the colour, is left out. Only open and visible reports are searched, and only their title and public summary.

## Photo search

Configure `JINA_API_KEY` for the web app to enable photo search. The web app uses the matching worker’s Jina model and request format. Query photos are normalized in memory and sent to Jina. Equista stores neither the query photo nor its vector. Signed-in viewers can run ten photo searches per hour. The search shows only safe Found listing fields. The photo band uses cosine similarity of at least 0.8 for High photo similarity.

## Feedback

Feedback belongs to the actor and the candidate’s revision pair. Rejections suppress suggestions and inbox alerts for that actor. A changed verdict replaces the previous verdict and reason. Rank, factors and band are recorded at first feedback so later ranker changes do not reattribute observations.

The matching admin panel reports precision among labelled suggestions at rank 1 and ranks 1–5, and the confirmed share of all labelled suggestions. An empty denominator displays a dash. The funnel counts labelled suggestions, subsequent claims by the same actor linking the same Lost and Found reports, and completed handovers for those claims. Claims submitted without a linked Lost report are outside this attribution rule.

For a disposable or staging database only, pass its URL explicitly to `node evaluation/feedback-export.mjs "<database-url>"` and redirect stdout to a JSON file if needed. The export reads no environment files and includes ranker version, band, rank, stored factors, verdict and reason.
