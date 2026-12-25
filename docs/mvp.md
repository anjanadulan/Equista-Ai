# EquistaAI MVP Specification

*Campus lost and found matching system*

Higher Diploma in Software Engineering, batch 2026.1F, National Institute of Business Management

Planning draft 0.1, 29 November 2026

EquistaAI gives campus users one place to report lost and found belongings. It ranks plausible matches using descriptions, photos when available, and campus context. Fixed rules can approve a clear claim on a low-value item ([instant approval](ownership-proof.md#8-instant-approval)). A custodian checks private ownership evidence before releasing an item. The minimum viable product (MVP) covers this entire workflow for one approved campus unit or a simulated campus.

## Scope and users

| Role | Responsibilities in the MVP |
| --- | --- |
| Student or staff reporter | Creates and manages their own reports, searches safe listings, reviews suggested matches and submits a private claim. |
| Custodian | Moderates reports, reviews claims, resolves disputes and records an approved handover. |
| System administrator | Manages staff roles, item categories and campus zones. Reviews the audit trail within assigned permissions. |

### Included in the first release

Responsive web access, accounts and role-based permissions, report creation and moderation, optional private photos, keyword search, AI-assisted ranking with explanations, in-app notifications, ownership review, handover records and audit history.

### Proposed scope decisions

Start with an English interface and common belongings such as bags, bottles, umbrellas and headphones. Defer admin statistics exports, multilingual interface and matching, mobile apps, push notifications and cross-campus matching. The proposal lists exports and a multilingual interface among broader requirements. Confirm these deferrals when the team agrees the release scope.

### Implementation baseline

The inspected main branch (da3c65f) contains a Next.js and TypeScript starter with shared UI setup. The reporting, database, matching and verification workflows in this document describe the work to implement.

## Core workflows and business rules

### 1 Reporting and search

A signed-in student or staff member chooses Lost or Found and enters a title, item category, description, approximate campus zone and event date and time. A photo is optional. The app saves the report and displays its status. Other signed-in campus users can search and filter a safe listing. A reporter can update, close or cancel an eligible report from their own account.

A safe listing shows the item type, category, a safe description, approximate zone and event date. Keep the full description and photos access-controlled. Exclude contact details, identifying marks and claim evidence from search previews. A custodian can hide an unsafe listing and record why.

### 2 Matching and notification

A new or updated report queues a matching job. The job compares open reports of the opposite type in compatible categories. It stores ranked candidates and the reasons behind them. The reporting user can open a suggestion and review its match factors and safe listing details. New suggestions generate in-app notifications. Keyword search remains available while matching is queued or degraded.

### 3 Claim review and handover

The claimant provides a private identifying detail or other evidence. A custodian reviews it, records an approval or rejection and resolves competing claims. Clear claims on low-value items are approved by fixed rules and checked at the desk. Only one claim can be approved for a found report at a time. The custodian records the date and outcome at handover. The app closes the found report, closes a linked lost report if verified and eligible, and records the action in the audit trail.

### Status and consistency rules

| Record | Allowed states and important transitions |
| --- | --- |
| Report | Open, closed or cancelled. Moderation visibility is tracked separately. Only open and visible reports enter matching. Protect reports tied to an approved claim from ordinary edits or closure until review resolves the claim. |
| Claim | Pending, approved, rejected, withdrawn or handed over. The claimant may withdraw a pending claim. Before handover, an authorized custodian may move an approval to rejected with a recorded reason. Handover is final for that found report. |
| Matching job | Queued, processing, complete or failed. Retry temporary failures. Only results for the latest report revision may become active. Closing, cancelling or hiding a report removes its candidates from active matching. |

## Functional requirements

Use these acceptance checks to verify the release. Each check should exercise the normal user or staff entry point with realistic sample data.

| ID | Required capability | Acceptance check |
| :---: | --- | --- |
| FR-01 | Account access and roles | An eligible campus user can register, sign in and out, and update their profile. The server enforces reporter, custodian and administrator permissions. |
| FR-02 | Report management | A reporter can create a lost or found report with or without a photo, edit an eligible report and close or cancel it. Invalid fields produce specific errors. |
| FR-03 | Search and safe listings | A signed-in user can filter open reports by type, category and zone, and search by keyword. Results omit private fields and hidden reports. |
| FR-04 | Candidate ranking | Creating or updating a report returns ranked candidates from eligible opposite-type reports. Reports without photos still receive a ranking when enough evidence is available. |
| FR-05 | Explanations and alerts | A suggestion displays the signals that contributed to its rank. The reporter can open and mark the associated in-app alert as read. A job retry does not duplicate the alert. |
| FR-06 | Private ownership claims | A reporter can submit and track a claim. Other reporters cannot view its evidence. Only authorized custodians can open evidence in the review interface or approve claims. The one exception is instant approval by fixed rules. |
| FR-07 | Claim review and handover | A custodian can approve or reject a pending claim with a reason. Competing approvals and repeated handovers cannot produce multiple releases for one found report. |
| FR-08 | Moderation and audit | A custodian can hide and restore reports with a reason. The audit trail records who acted, when and which record changed. Audit entries omit raw evidence and secrets. |
| FR-09 | Admin configuration | An administrator can assign authorized staff roles and manage categories and campus zones. Retiring a category or zone preserves historical reports and records. |
| FR-10 | Matching recovery | If an AI service times out, report submission still succeeds. Keyword search remains usable, and failed work can be retried without stale results or duplicate records. |

## Architecture and data handling

### Proposed components

| Component | Responsibility |
| --- | --- |
| Web app and API | Next.js and TypeScript handle forms, sessions, server-side validation and role checks. |
| PostgreSQL | Stores reports, claims and audit records. Provides keyword search. Add pgvector only if vector retrieval needs it. |
| Vercel Blob | Stores photos privately. PostgreSQL stores object keys and metadata. The app issues a short-lived grant before streaming a photo. The report’s owner sees it clearly. The other reporter in an active match sees a grey blur, and only when the photo is approved for matching. A reviewing custodian and a claimant whose claim is approved see it clearly ([rule](ownership-proof.md#1-who-sees-a-photo)). |
| Cloudflare Workers and Queues | Workers host the web app. Queues and Workers process matching outside submission. Retry temporary failures and route persistent failures for review and replay. |
| AI services | Jina creates image and text embeddings. Attributes such as colour are read on our own server with word lists. OpenAI is optional: it suggests form values from a found photo after the finder agrees. (The first plan used CLIP and GPT attribute extraction.) |

### Core records

Users and roles, categories, campus zones, reports, photo metadata, embeddings, match candidates, notifications, ownership claims, handover records and audit events. Store both report revisions, model versions and contributing signals with each score to support reprocessing and evaluation.

### Privacy and access

Validate uploads on the server and rate-limit sensitive actions. Separate safe listing fields from private details. Encrypt stored ownership evidence, keep credentials server-side and use encrypted transport. Limit external AI requests to approved item photos and non-sensitive text. Keep ownership evidence, contact details and credentials outside model requests and logs.

Before a real pilot, agree on who can register, who can access evidence, and when records and photos expire. Document consent, correction and deletion requests. Use sample data for development and testing until real data collection is authorized.

### Reliability and usability

Recover work if a report saves but queue submission fails. Make jobs safe to retry and enforce claim approval and handover rules in database transactions. Provide clear mobile layouts, keyboard navigation, labelled inputs and actionable error messages.

## Matching and evaluation

### Matching method

**Standardize.** Normalize category and item attributes. Generate embeddings for the signals that are available. Separately maintain a reproducible keyword baseline.

**Retrieve.** Select open, visible reports of the opposite type and a compatible category. Use approximate zone and time as scoring signals to allow for imprecise reports and items that have moved.

**Score.** Normalize signal scores to a common scale. Start with image 40%, text 30%, location 20% and time 10%. Reweight across available signals. Use the validation split for weight and threshold changes.

**Explain.** Show the strongest recorded contributing factors, such as similar wording or a nearby zone. A match score indicates ranking strength. Custodians decide whether ownership is verified.

### Evaluation data and comparisons

The proposal targets 150–300 distinct belongings, with 2–3 photos under different angles or lighting and 1–2 independently written descriptions per item. Label each physical item with an ID, include lookalike negatives within each split and keep all records for an item in a single split. Exclude faces, identity documents and private content. Use a smaller documented sample if the full dataset is unavailable.

Compare keyword search, text-only ranking, image-only ranking and combined ranking on the same held-out queries. Document how the image-only method handles queries without photos. Report a photo-available subset and a separate missing-photo check. Also compare the combined model with and without location and time to measure their contribution.

### Measures and evidence

| Measure | What the team should record |
| --- | --- |
| Retrieval quality | Hit@5 is the share of queries with a correct result in the top five. Mean reciprocal rank averages 1 divided by the first correct rank, with zero for a miss. Report false suggestions separately for queries with no matching item. |
| Latency and reliability | Report median and 95th-percentile ranking latency at 100, 1,000 and 5,000 reports. Include job failures, retries and fallback behavior. |
| Usability and privacy | Record completion and time for report, claim and review tasks. Record access-control failures and verify that displayed reasons match stored factors. |

## Delivery plan and release readiness

The proposal allows 16 weeks in two-week sprints. Build and review the responsive frontend with sample data first. Then connect identity, persistence and keyword search before adding AI matching.

| Weeks | Delivery milestone |
| :---: | --- |
| 1–2 | Build the responsive reporter, custodian and administrator screens with sample data. Review navigation, form states and accessibility. |
| 3–4 | Establish the PostgreSQL schema and seed data. Connect account screens to Neon Auth and enforce server-side role checks. |
| 5–6 | Connect the report and search screens to PostgreSQL. Add protected photo uploads, the keyword baseline and labelled samples. |
| 7–8 | Add background processing and reproducible image and text embeddings. |
| 9–10 | Implement combined ranking, stored reasons, notifications and failure recovery. |
| 11–12 | Complete claim review, handover, moderation, staff tools and audit history. |
| 13–14 | Run retrieval, access-control, performance and usability checks. Fix priority defects. |
| 15–16 | Prepare deployment and recovery instructions. Review evidence and decide pilot readiness. |

### Release criteria

Pass FR-01 through FR-10. Use test data to verify the full workflow from report submission to a candidate suggestion, approved claim and recorded handover. Pass all predefined role and ownership checks. Verify the accuracy of match explanations and exercise recovery, including job retry and replay.

The research target is for combined ranking to improve Hit@5 or mean reciprocal rank over the keyword baseline. Record the measured result either way. Agree on acceptable ranking latency and task completion thresholds before evaluation. Start a real campus pilot only once the institution approves participation and data handling.

### Decisions to confirm before pilot

Confirm campus access and staff role assignment, retention and deletion periods, test thresholds and the approved inference setup. The proposal’s planning estimate is LKR 10,000+ for the prototype. Confirm current usage estimates and assign ownership of hosting, credentials and recovery.

### Basis for this specification

EquistaAI Final Project Proposal, Chapters 1–4 and appendices (November 2026). Equista-Ai repository, main branch at commit da3c65f. The proposal describes requirements and research targets. The checkout establishes the implementation baseline.
