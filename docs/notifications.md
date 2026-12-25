# Notifications

The inbox shows workflow notifications, active match alerts, and private preset thank-yous in chronological order. Each item has its own read state. Mark all as read covers every page. The workspace bell counts unread workflow notifications and active match alerts. Reporters and Custodians have an inbox entry, and Administrators see it when they have a workflow notification.

| Event | Recipients |
| --- | --- |
| Claim submitted | Found report owner and every Custodian, once per claim |
| Claim approved, rejected, revoked, or withdrawn | Claimant. An approval says to wait when the item is not at the desk |
| Claim approved while the item is not at the desk | Finder, who is asked to bring it |
| Item received at the desk after an approval | Claimant, once |
| Handover completed | Claimant and finder |
| Handover incomplete | Claimant, once per recorded attempt |
| Report hidden or restored by staff | Report owner, once per visibility change |
| Report hidden by our rules until staff look | Report owner only. Nothing is sent when their own edit shows it again |

Workflow notifications use fixed copy. Evidence, decision reasons, moderation reasons, handover notes, report details, names, and addresses stay out of notification titles and bodies. Decision reasons remain on the authorized claim page. Inbox reads and updates use the recipient ID from the verified server session. Workflow links retain the destination's own access checks.

## Optional email delivery

Server environment variables:

- `RESEND_API_KEY`
- `NOTIFICATION_EMAIL_FROM`
- `NOTIFICATION_APP_ORIGIN`
- `CRON_SECRET`

Set a Resend-verified sender and the HTTPS origin of this deployment. `vercel.json` calls `GET /api/cron/notifications` once a day, because the free Vercel plan refuses more. [Run it more often](deployment.md#send-notifications-more-often) before you rely on email or push. One call sends batches of five emails and 20 pushes until none are waiting or 35 seconds have passed. Without the Resend API key or sender, the authorized route returns a disabled result without leasing jobs. Notifications created while delivery is disabled remain pending for three days. Older ones are never sent, so turning delivery on does not send months of old messages.

The app database role needs server-side read access to `neon_auth."user"` columns `id`, `email`, and `"emailVerified"`. The delivery worker looks up verified campus addresses by profile ID at send time and skips deleted profiles. Addresses are never copied into notifications or the outbox. Emails contain only the notification title and the workspace inbox link. Match alerts and private thank-yous are in-app items.

Workers lease jobs before sending and reuse the notification ID in the Resend idempotency key. Temporary failures back off exponentially and stop after eight tries or when the notification is three days old. When Resend answers that it did not send the email (425, 429 or most 5xx), the next daily run tries again. When there was no clear answer (timeout, network error, 408, 409, 502, 504), the email may have been sent, so it is repeated only within 23 hours of that try, before Resend's 24-hour idempotency window closes. With a daily schedule such an email is not tried again. Missing eligible addresses and permanent provider failures end the delivery job without affecting the inbox. Confirm the database role's Auth read permissions and the sender configuration in the deployment before enabling the schedule.

There is no per-person switch for email yet. Everyone with a verified campus address gets it once delivery is enabled.
