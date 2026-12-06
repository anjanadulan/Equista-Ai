# Match feedback and photo search

Apply migration `0017_match_feedback.sql` using the normal deployment migration process. Configure `JINA_API_KEY` for the web app to enable photo search. The web app uses the matching worker’s Jina model and request format. Query photos are normalized in memory and sent to Jina. Equista stores neither the query photo nor its vector. Signed-in viewers can run ten photo searches per hour. The search shows only safe Found listing fields. The photo band uses cosine similarity of at least 0.8 for High photo similarity.

Feedback belongs to the actor and the candidate’s revision pair. Rejections suppress suggestions and inbox alerts for that actor. A changed verdict replaces the previous verdict and reason. Rank, factors and band are recorded at first feedback so later ranker changes do not reattribute observations.

The matching admin panel reports precision among labelled suggestions at rank 1 and ranks 1–5, and the confirmed share of all labelled suggestions. An empty denominator displays a dash. The funnel counts labelled suggestions, subsequent claims by the same actor linking the same Lost and Found reports, and completed handovers for those claims. Claims submitted without a linked Lost report are outside this attribution rule.

For a disposable or staging database only, pass its URL explicitly to `node evaluation/feedback-export.mjs "<database-url>"` and redirect stdout to a JSON file if needed. The export reads no environment files and includes ranker version, band, rank, stored factors, verdict and reason.
