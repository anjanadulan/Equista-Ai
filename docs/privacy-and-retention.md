# Privacy and retention

EquistaAI stores campus lost-and-found records to help people recover items and document the return. Before a real pilot, the campus operator should approve the retention windows, name the contact for privacy requests and document the basis and review period for records kept for accountability.

## Retention policy

The single row in `equista.settings` holds these application defaults. An authorized database operator can change the values after campus approval.

| Setting | Default | Purpose |
| --- | --- | --- |
| `report_idle_days` | 60 days since the current revision was created | Close inactive listings while giving participants time to recover an item. An approved claim locks the report against auto-closure. Items held at the desk are skipped: `desk_disposal_days` governs them. |
| `reminder_lead_days` | 7 days before auto-closure | Give the owner time to update a still-relevant report. Only one notification is queued for each report revision. No reminder is sent for an item at the desk. |
| `photo_grace_days` | 30 days after closure or cancellation | Allow short-term follow-up before deleting private images. A pending or approved claim on either linked report pauses the purge. |
| Account deletion | Next eligible cron batch | Cancel open reports and expire their private photos without waiting for the usual grace period. The same claim safeguard applies. A report whose item is held at the desk stays open so that the owner can claim it, but its photo is deleted in the same way. |

The system records auto-closure with a null audit actor. Older reports use their recorded closure time, or the migration time when no closure event exists. A photo becomes unavailable when the database marks it for purge. A separate timestamp records successful Blob deletion. Failed deletions become eligible for another attempt after ten minutes. Shared photo references must all be eligible before the blob is marked.

Audit events, handovers, reward ledger entries and the record that a claim was [approved by fixed rules](ownership-proof.md#8-instant-approval) (time, rules version and who confirmed it, no answers) support custody disputes, investigations and reconciliation. The automated job keeps these records and the profile ID they reference. Account deletion replaces the display name with `Deleted user` and removes the leaderboard alias and campus watch, including dismissed watch entries. When the desk holds an item, its title, public summary, category and place stay listed under `Deleted user` until it is collected or disposed of. No custodian becomes the owner, so the private text appears in nobody's reports or download. Custodians can read it on the desk page of the item, as before, and opening it is recorded in the audit trail at most once an hour. A photo that was not compared yet is no longer sent for matching. A comparison that is already stored stays in use until the report closes. No new notifications are written for a deleted account. Report revisions, claim decisions and encrypted claim evidence remain in the workflow history. The campus operator must review retention for those records, including whether private text or claim evidence can be erased under a separate request. The application policy does not set a disposal date for accountability records or provider backups.

## Who sees a photo

A report photo is private. Its owner sees it clearly. Someone whose report matches it sees only a few grey dots, and only when the owner allowed matching. A custodian sees it clearly while reviewing a claim on the item, and each review is written to the audit trail at most once an hour. The claimant sees the found item clearly once the claim is approved. Nobody else sees it. The full rule is in [ownership proof](ownership-proof.md#1-who-sees-a-photo).

When somebody chooses a photo in a report or in photo search, their own browser looks for faces and personal numbers and covers them before anything is uploaded. The files for this come from our site, and the uncovered photo is not sent anywhere. The check misses some things, so the person still has to look. [What it finds](photo-first-reporting.md#automatic-covers).

Photos leave our systems in three cases, always with the covers on them. An approved report photo goes to Jina for matching. A search photo goes to Jina and is not stored. A found photo goes to OpenAI only when the finder ticks the separate box for suggestions, and that feature is off without `OPENAI_API_KEY`.

## Public text

Everyone who is signed in can read the title and description of an open listing. The form refuses phone numbers, NICs, student numbers, email addresses, bank card numbers and links there, and asks people to put them in the private details. It misses some, for example a number with unusual signs in it, so custodians can still hide a listing. The database and the audit trail store the kind of problem and the version of the rules, never the words. [How listings are checked](custodian-desk.md#check-listings).

With `OPENAI_API_KEY` set, the title and description also go to OpenAI's moderation model after saving, without a name, an id or any private detail. A text in which our rules found something is not sent. A personal detail that the rules miss would be sent with the rest. Without the key nothing is sent.

## Hidden details and answers

Finders and custodians can store up to four questions with answers about a found item. Claimants answer them. Both are encrypted with `CLAIM_EVIDENCE_KEYS` before they reach the database and are never sent to an AI provider. A finder who asks for suggestions gets questions and answers from OpenAI, made from the covered photo. What the finder changes, writes and saves is not sent back. The questions are deleted when the report closes. Each claim keeps its own sealed copy with the answers, as part of the claim history described above. The key must therefore be kept as long as the claims are.

## Personal data requests

| PDPA provision | EquistaAI process |
| --- | --- |
| Section 9, retention limits | Review how long each category is needed. The application enforces the listing and private photo windows above. |
| Section 13, access | Use **Download my data** on **Your account**. The JSON includes the signed-in user’s profile, report revisions and private details, their own claim evidence and answers, hidden details they wrote for their own finds, alerts, notifications and reward ledger. Staff should handle supplementary requests, including processing information required by Schedule V. |
| Section 15, rectification or completion | Update the display name on **Your account** and correct eligible reports through the workspace. Staff should handle corrections to other data, including data in locked or historical records. |
| Sections 16 and 17, erasure and request handling | **Delete account** anonymises the application profile and signs the user out. Withdraw pending claims first. Approved claims must be resolved before the claimant or affected report owner can delete their account. Requests that need a broader erasure decision or cannot proceed through self-service require staff review under the Act. |

The installed Neon Auth server SDK exposes `deleteUser`, which the server action calls after application deletion. The provider can require additional verification or decline the request. Check provider-side completion before confirming identity erasure. The deleted application profile blocks workspace access even if the provider identity remains.

[Personal Data Protection Act, No. 9 of 2022](https://documents.gov.lk/view/acts/2022/3/09-2022_E.pdf) · [Personal Data Protection (Amendment) Act, No. 22 of 2025](https://www.dpa.gov.lk/acts/22-2025_E_251104_201549.pdf)

## Schedule the retention job

`vercel.json` runs `GET /api/cron/retention` once a day. [Scheduled jobs](deployment.md#scheduled-jobs) covers the schedule, the secret and other schedulers.

| Environment variable | Purpose |
| --- | --- |
| `CRON_SECRET` | Authorizes the scheduled request. |
| `DATABASE_URL` | Connects the job to the application database. |
| `BLOB_READ_WRITE_TOKEN` | Deletes private photos from the project’s Blob store. |

The endpoint processes up to 25 closures, reminders, photo marks, Blob deletion attempts and older listings to check per call and returns the counts. A Blob failure returns them with HTTP 503 and leaves the photo for the next run. If a rollout starts with a large backlog, call the endpoint again until the counts are zero.
