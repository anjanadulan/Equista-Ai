# Notifications

The inbox shows workflow notifications, active match alerts, and private preset thank-yous in chronological order. Each item has its own read state. Mark all as read covers every page. The workspace bell counts unread workflow notifications and active match alerts. Reporters and Custodians have an inbox entry, and Administrators see it when they have a workflow notification.

| Event | Recipients |
| --- | --- |
| Claim submitted | Found report owner and every Custodian, once per claim |
| Claim approved, rejected, revoked, or withdrawn | Claimant |
| Handover completed | Claimant and finder |
| Handover incomplete | Claimant, once per recorded attempt |
| Report hidden or restored | Report owner, once per visibility change |

Workflow notifications use fixed copy. Evidence, decision reasons, moderation reasons, handover notes, report details, names, and addresses stay out of notification titles and bodies. Decision reasons remain on the authorized claim page. Inbox reads and updates use the recipient ID from the verified server session. Workflow links retain the destination's own access checks.

## Optional email delivery

Server environment variables:

- `RESEND_API_KEY`
- `NOTIFICATION_EMAIL_FROM`
- `NOTIFICATION_APP_ORIGIN`
- `CRON_SECRET`

Set a Resend-verified sender and the HTTPS origin of this deployment. Configure a scheduler to send `GET /api/cron/notifications` with `Authorization: Bearer <CRON_SECRET>`. A one-minute schedule processes up to five jobs per run. Without the Resend API key or sender, the authorized route returns a disabled result without leasing jobs. Notifications created while delivery is disabled remain pending.

The app database role needs server-side read access to `neon_auth."user"` columns `id`, `email`, and `"emailVerified"`. The delivery worker looks up verified campus addresses by profile ID at send time and suppresses delivery to profiles deleted under migration 0014. Addresses are never copied into notifications or the outbox. Emails contain only the notification title and the workspace inbox link. Match alerts and private thank-yous are in-app items.

Workers lease jobs before sending and reuse the notification ID in the Resend idempotency key. Temporary failures back off exponentially. Attempts stop after eight tries or 23 hours from the first lease, before Resend's 24-hour idempotency window closes. Missing eligible addresses and permanent provider failures end the delivery job without affecting the inbox. Confirm the database role's Auth read permissions and the sender configuration in the deployment before enabling the schedule.

TODO: Add a per-user email preference in Account and apply it during recipient lookup.
