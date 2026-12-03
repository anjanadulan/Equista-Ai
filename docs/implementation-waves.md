# EquistaAI MVP Implementation Waves

This plan expands the eight two-week sprints in the EquistaAI MVP specification. The checkout at commit da3c65f provides the Next.js and TypeScript starter. Each wave ends with behavior the team can verify before depending on it.

**Goal.** Deliver the campus workflow from report creation and search through candidate matching, private claims and verified handover.

**Architecture.** Next.js handles the user and staff interfaces and server-side authorization. PostgreSQL stores workflow state and supports keyword search. Private Vercel Blob storage holds photos. Cloudflare Workers and Queues process matching in the background using Jina embeddings and GPT-extracted item attributes.

**Release boundary.** Plan for one approved campus unit or a simulated campus. Use the proposed English-first scope, with in-app alerts and common belongings. Confirm the deferral of multilingual features and admin exports when agreeing the scope.

## Wave 1 Frontend and user flows

**Weeks 1–2.** Build the full interface against fixtures so the team can review the product before connecting backend features.

- [x] Map navigation for campus reporters, custodians and administrators. Establish the responsive layout and shared form, list, status and feedback components.
- [x] Build sign-in, registration, report creation and editing, My Reports, search, candidate details and the in-app inbox.
- [x] Build the claim and handover screens, custodian review queue, moderation and administration screens.
- [x] Use sample records and simulated role states to exercise the flows. Include empty, loading, invalid, forbidden and failed states. Keep fixtures behind replaceable data interfaces.

**Exit check.** The team can walk through the reporter, custodian and administrator flows with sample data on desktop and mobile. Forms and navigation work with a keyboard. Feedback and route decisions are recorded before backend integration.

See the [Wave 1 walkthrough and review log](wave-1-review.md).

## Wave 2 Identity and database foundations

**Weeks 3–4.** Connect the account screens and establish the data the remaining flows rely on. Depends on Wave 1.

- [x] Agree on campus account eligibility, roles, evidence access and the report and claim transitions that must be audited.
- [ ] Set up PostgreSQL migrations, fixtures and role-specific sample accounts for the first live workflow.
- [x] Connect registration, sign-in, sign-out and account screens to Neon Auth. Check authentication and permissions on the server.
- [x] Agree on the evaluation protocol and set ranking latency and task completion thresholds before evaluation begins.

**Exit check.** A teammate can initialize the configured Neon database, register or sign in, and verify that signed-out users and users with the wrong role are denied server-side. Four verified campus test accounts are needed to bind the sample roles and complete the walkthrough.

See the [Wave 2 workflow rules and evaluation protocol](wave-2-foundations.md) and the [account walkthrough](../README.md#walk-through-the-campus-account-flow).

**Requirements.** FR-01.

## Wave 3 Live reports photos and keyword search

**Weeks 5–6.** Replace report and listing fixtures with real data and establish the evaluation baseline. Depends on Wave 2.

- [x] Persist lost and found reports. Validate the required fields, support reports without photos and enforce owner-only changes. Record a revision when matching inputs change.
- [x] Connect optional photo uploads to private Vercel Blob storage. Validate uploads and authorize short-lived access.
- [x] Connect listing and search screens to PostgreSQL keyword search. Return safe fields only. Exclude closed, cancelled and hidden reports.
- [x] Prepare sample evaluation items and lookalike examples. Split by physical item before forming pairs. Save the procedure for rerunning the keyword baseline.

**Exit check.** A reporter can create, edit, close and cancel their own reports, with or without photos. A second account cannot edit those reports or read private media. A teammate can reproduce the keyword baseline.

**Requirements.** FR-02 and FR-03.

See the [Wave 3 verification and keyword baseline](wave-3-reports-and-keyword.md).

## Wave 4 Background matching and embeddings

**Weeks 7–8.** Make report processing independent of the report submission request. Depends on Waves 2–3.

- [x] Save matching job intent with each relevant report revision so a failed enqueue can be recovered. Consume jobs through Workers and Queues.
- [x] Make retries safe. Cache image and text embeddings by report revision and model version, and skip image processing when a photo is absent. Run CLIP inference separately from the application Worker.
- [x] Restrict GPT attribute extraction to approved non-sensitive fields. A provider outage leaves the report saved and keyword search available.
- [x] Record processing state, make failed jobs visible for review and support replay. Prevent outputs for superseded revisions from becoming active.

**Exit check.** A report saves even when inference is unavailable. A retried job produces one active embedding set per revision and model version. A late result for an edited report cannot replace the latest result.

**Requirements.** Prerequisite for FR-04 and FR-05. Implements the processing and recovery portion of FR-10.

See [Wave 4 setup and recovery](wave-4-background-matching.md) for infrastructure setup and the pending live exit check.

## Wave 5 Ranked candidates and notifications

**Weeks 9–10.** Turn background processing into a useful reporter feature. Depends on Waves 3–4.

- [x] Retrieve open, visible, opposite-type reports with compatible categories. Use campus zone and time as soft scoring signals.
- [x] Normalize features and start at 40% image, 30% text, 20% location and 10% time. Reweight across available features and use validation data to set the threshold. Store both report revisions, model versions and contributing factors.
- [x] Display ranked candidates and explanations drawn from stored factors. Recheck eligibility when a report changes, closes or is hidden.
- [x] Add an in-app inbox with read status. Deduplicate alerts when jobs retry or reprocess the same suggestion.

**Exit check.** Paired backpack reports can produce an explained suggestion with or without photos. A candidate from a closed or superseded report disappears. Replaying a job does not duplicate an alert.

**Requirements.** FR-04, FR-05 and the stale-result portion of FR-10.

See [Wave 5 calibration and verification](wave-5-ranked-matches.md).

## Wave 6 Claims handover and staff tools

**Weeks 11–12.** Complete the item return workflow. Staff work can start after Wave 3 once roles and safe listings are available.

- [x] Add private claims from found listings and suggestions. Protect ownership evidence in storage and restrict review to authorized custodians.
- [x] Build the custodian review queue, approval and rejection with reasons, and pre-handover revocation. Allow claimants to withdraw pending claims.
- [x] Record handover and close the found report transactionally. Close a linked lost report only when verified and eligible. Enforce at most one active approval and one completed handover per found report.
- [x] Add hide and restore actions, staff role assignment, category and zone administration, and audit history. Retire taxonomy entries without breaking historical records.

**Exit check.** A custodian can verify and return an item from a keyword result or an AI suggestion. Simultaneous approvals or replayed handovers leave one valid outcome. Unauthorized users cannot read claim evidence.

**Requirements.** FR-06, FR-07, FR-08 and FR-09.

[Wave 6 setup and verification](wave-6-claims-and-staff.md)

## Wave 7 Evaluation and hardening

**Weeks 13–14.** Collect evidence against the release criteria. Depends on Waves 5–6.

- [ ] Run FR-01 through FR-10 against seeded scenarios, including missing photos, private data access, stale results, repeated jobs and competing claims.
- [ ] Compare keyword, text-only, image-only and combined ranking on held-out queries. Report Hit@5, mean reciprocal rank and false suggestions for queries with no match. Include a missing-photo check and compare combined ranking with and without location and time.
- [ ] Measure median and 95th-percentile ranking latency at 100, 1,000 and 5,000 reports. Record retry outcomes and whether keyword search remains usable during provider failures.
- [ ] Check completion and time for reporting, claiming and reviewing. Verify that displayed explanations match stored scoring factors. Fix defects that block the agreed release criteria.

**Exit check.** The team can reproduce the results, show which release checks pass and explain any remaining blockers. Report the measured ranking outcome even if combined ranking does not outperform keyword search.

## Wave 8 Staging and pilot readiness

**Weeks 15–16.** Prepare a repeatable release and decide whether campus use can begin. Depends on Wave 7.

- [ ] Prepare staging configuration, database migrations, secrets, seed data and the release runbook. Document rollback, recovery, monitoring and responsibility for failed job review.
- [ ] Verify the complete workflow in staging with sample data. Exercise recovery for a failed matching job and confirm staff roles and private media controls.
- [ ] Confirm retention and deletion procedures, participant consent, incident handling and staff ownership. Record the release decision and any unresolved blockers.

**Exit check.** Staging passes all release criteria. Begin a real campus pilot after institutional approval of participation and data handling. Use the simulated campus until approval is in place.

## Dependency summary

The main path is frontend, identity and database foundations, live reports and search, background matching, ranking, evaluation and staging. The staff claim and handover workflow can run in parallel with background matching and ranking after Wave 3. Both paths must finish before evaluation.

