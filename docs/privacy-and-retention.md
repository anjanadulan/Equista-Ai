# Privacy and retention

EquistaAI stores campus lost-and-found records to help people recover items and document the return. Before a real pilot, the campus operator should approve the retention windows, name the contact for privacy requests and document the basis and review period for records kept for accountability.

## Retention policy

The single row in `equista.retention_policy` holds these application defaults. An authorized database operator can change the values after campus approval.

| Setting | Default | Purpose |
| --- | --- | --- |
| `report_idle_days` | 60 days since the current revision was created | Close inactive listings while giving participants time to recover an item. An approved claim locks the report against auto-closure. |
| `reminder_lead_days` | 7 days before auto-closure | Give the owner time to update a still-relevant report. Only one notification is queued for each report revision. |
| `photo_grace_days` | 30 days after closure or cancellation | Allow short-term follow-up before deleting private images. A pending or approved claim on either linked report pauses the purge. |
| Account deletion | Next eligible cron batch | Cancel open reports and expire their private photos without waiting for the usual grace period. The same claim safeguard applies. |

The system records auto-closure with a null audit actor. Older reports use their recorded closure time, or the migration time when no closure event exists. A photo becomes unavailable when the database marks it for purge. A separate timestamp records successful Blob deletion. Failed deletions become eligible for another attempt after ten minutes. Shared photo references must all be eligible before the blob is marked.

Audit events, handovers and reward ledger entries support custody disputes, investigations and reconciliation. The automated job keeps these records and the profile ID they reference. Account deletion replaces the display name with `Deleted user` and removes the leaderboard alias and campus watch, including dismissed watch entries. Report revisions, claim decisions and encrypted claim evidence remain in the workflow history. The campus operator must review retention for those records, including whether private text or claim evidence can be erased under a separate request. The application policy does not set a disposal date for accountability records or provider backups.

## Personal data requests

| PDPA provision | EquistaAI process |
| --- | --- |
| Section 9, retention limits | Review how long each category is needed. The application enforces the listing and private photo windows above. |
| Section 13, access | Use **Download my data** on **Your account**. The JSON includes the signed-in user’s profile, report revisions and private details, their own claim evidence, alerts, notifications and reward ledger. Staff should handle supplementary requests, including processing information required by Schedule V. |
| Section 15, rectification or completion | Update the display name on **Your account** and correct eligible reports through the workspace. Staff should handle corrections to other data, including data in locked or historical records. |
| Sections 16 and 17, erasure and request handling | **Delete account** anonymises the application profile and signs the user out. Withdraw pending claims first. Approved claims must be resolved before the claimant or affected report owner can delete their account. Requests that need a broader erasure decision or cannot proceed through self-service require staff review under the Act. |

The installed Neon Auth server SDK exposes `deleteUser`, which the server action calls after application deletion. The provider can require additional verification or decline the request. Check provider-side completion before confirming identity erasure. The deleted application profile blocks workspace access even if the provider identity remains.

[Personal Data Protection Act, No. 9 of 2022](https://documents.gov.lk/view/acts/2022/3/09-2022_E.pdf) · [Personal Data Protection (Amendment) Act, No. 22 of 2025](https://www.dpa.gov.lk/acts/22-2025_E_251104_201549.pdf)

## Schedule the retention job

After deploying the application and applying the migrations, configure a scheduler to call `GET /api/cron/retention` daily. Vercel Cron uses a `crons` entry for that path with a daily UTC schedule. A different scheduler must send an `Authorization` header using the Bearer scheme and the value of `CRON_SECRET`.

| Environment variable | Purpose |
| --- | --- |
| `CRON_SECRET` | Authorizes the scheduled request. |
| `DATABASE_URL` | Connects the job to the application database. |
| `BLOB_READ_WRITE_TOKEN` | Deletes private photos from the project’s Blob store. |

The endpoint processes up to 25 closures, reminders, photo marks and Blob deletion attempts per invocation. It returns counts. A Blob failure returns the counts with HTTP 503 and leaves the object eligible for retry. Check the scheduler’s responses for failures and use additional runs if a rollout creates an initial backlog. Schedule the notification delivery job separately for reminders sent by email. [Vercel cron configuration](https://vercel.com/docs/project-configuration/vercel-json#crons)
