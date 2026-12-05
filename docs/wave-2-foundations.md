# Wave 2 identity, data, and evaluation

## Campus access

The pilot covers one campus. Self-registration accepts verified mailboxes at `student.nibm.lk` and `nibm.lk`. Allowed domains match exactly. All self-registered accounts start as Reporters, regardless of their email domain. Staff privileges require an explicit app role assignment.

Every eligible account can manage its own reports and claims, read its own claim evidence, and use search, matches, Inbox, and rewards. Staff roles add the capabilities listed below.

| Assigned role | Additional workspace access |
| --- | --- |
| Reporter | Personal workspace |
| Custodian | Campus review, claim evidence for review, handover, and moderation |
| Administrator | Staff roles, categories, zones, matching jobs, and audit metadata |

A custodian needs another custodian to decide or hand over a claim when they are the claimant or own either linked report. Custodians also need another custodian to hide or restore their own reports. Reward review requires independent staff, and finders cannot earn credit for handovers they record.

Neon Auth owns credentials and sessions. The application uses the verified Neon UUID to find the active database profile. Server pages and actions check eligibility and role on access. Wave 3 connects reporter-owned reports and safe search to PostgreSQL. Claim, matching, and staff previews use in-memory samples until their live workflows are implemented.

## Workflow and audit

- Reports start open and visible. Owners can revise, close, or cancel eligible reports. Hide and restore are independent of report status and require a reason. A new matching revision retains its predecessor.
- Claims start pending. Reporters can withdraw their own pending claim. A custodian can approve or reject a pending claim, or revoke an approval before handover by rejecting it with a reason. Approval locks ordinary edits to the affected reports. A found report and a linked lost report each allow one active approval.
- A custodian can record an incomplete attempt with a reason and keep the approval. A completed handover is final for its found report. It closes the found report and any linked lost report that was explicitly verified and remains eligible. It also rejects competing pending claims on the reports just closed, in the same transaction.
- PostgreSQL appends audit events for report creation, revision, status and visibility changes, claim submission and transitions, handover attempts and outcomes, and role changes. Entries include actor, subject, timestamp, and structured outcome. The audit payload uses state and ID fields. Evidence, free-text reasons, credentials, and private descriptions stay outside the payload.
- Future workflow mutations should validate the actor in the server data-access layer and set `equista.actor_id` with transaction-local `set_config` before writing. Report, claim, and handover writes share a transaction lock for the single-campus workflow. Keep these transactions short.
- Claim evidence is separate from the claim record. The evidence storage contract is AES-256-GCM ciphertext with the authentication tag appended, a 12-byte nonce, and a key version. The server-only read path returns ciphertext for the claimant or a custodian. Live evidence collection, key management, and decryption arrive with the claims workflow.

## CLIP storage and ranking

Store 512-dimensional CLIP ViT-B/32 vectors separately for text and image. The lookup key contains report ID, revision, modality, and model version. The model version identifies both the checkpoint and preprocessing. Image vectors reference an actual photo row. Current-revision matching filters by open, visible, opposite-type reports in the same category and uses exact cosine distance. `equista.rank_clip` is the single-modality database baseline. Wave 4 generates embeddings, and Wave 5 combines ranking signals and records explanations.

## Evaluation protocol

- Use 150–300 consented or synthetic physical items when available, with independently written descriptions and photos from different angles. Keep faces, identifying documents, and claim evidence out of the dataset.
- Assign a physical-item ID. Freeze a reproducible split by physical item before constructing pairs. Use separate validation and held-out partitions. Form lookalike negatives within each partition, and include queries with no correct result.
- Freeze the model version, seed, candidate filters, score weights, and threshold before running held-out queries. Compare keyword, text-only, image-only, and combined ranking on the same queries. Report the photo-available subset, missing-photo results, and the combined comparison with and without the location and time signals.
- Record Hit@5, mean reciprocal rank, and false suggestions on no-match queries. Record the number of queries in each group. Report combined-ranking results even if the keyword baseline wins.
- Measure warm p50 and p95 at 100, 1,000, and 5,000 reports. Start the timer when query embeddings are available. Stop when ranking returns its ordered candidates. Report cold-start latency separately and record the environment and input sizes. The threshold is **warm p95 at or below 1 second at 5,000 reports**.
- Observe unaided reporting, claiming, and custodian review on desktop and mobile. Time each attempt from the task prompt to the recorded result. Report success counts and completion times by task. Each task must reach **at least 90% unaided completion** within **3 minutes for reporting or claiming** and **5 minutes for review**.
- Record role, resource ownership, and expected access for each denial scenario. Exercise the signed-out and wrong-role deep links as well as evidence reads, retries, competing approvals, stale results, and unavailable inference. Record whether each release check passes and what remains unresolved.
