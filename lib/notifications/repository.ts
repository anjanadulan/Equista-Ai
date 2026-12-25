import "server-only"

import { cache } from "react"
import { getDatabase } from "@/lib/db"
import {
  INBOX_PAGE_SIZE,
  countUnreadMatchAlerts,
} from "@/lib/matching/repository"
import { isReportId } from "@/lib/reports/validation"
import type { ThanksPreset } from "@/lib/community/model"

type InboxEntry = {
  id: string
  source: "match" | "notification" | "thanks"
  kind: string
  title: string
  body: string | null
  href: string | null
  /** Item the message is about, when this person can open it. */
  itemTitle: string | null
  itemSummary: string | null
  preset: ThanksPreset | null
  at: string
  read: boolean
}

export async function listInbox(actor: string, page: number) {
  const rows = await getDatabase()`
    WITH entry AS (
      SELECT *, (regexp_match(href, '^/workspace/(?:claims|review)/([0-9a-f-]{36})$'))[1]::uuid AS claim_id,
        (regexp_match(href, '^/workspace/reports/([0-9a-f-]{36})$'))[1]::uuid AS report_id
      FROM equista.inbox_entries
      WHERE recipient_id = ${actor}
      ORDER BY created_at DESC, source, id DESC
      LIMIT ${INBOX_PAGE_SIZE + 1} OFFSET ${(page - 1) * INBOX_PAGE_SIZE}
    )
    SELECT entry.id, source, entry.kind, entry.title, body, href, preset, entry.created_at::text AS at,
      read_at IS NOT NULL AS read, coalesce(claimed.title, item.title) AS "itemTitle",
      coalesce(claimed.summary, item.safe_summary) AS "itemSummary"
    FROM entry
    JOIN equista.profiles AS actor ON actor.id = entry.recipient_id
    LEFT JOIN equista.claims AS claim ON claim.id = entry.claim_id
      AND (claim.claimant_id = actor.id
        OR (actor.role = 'Custodian' AND NOT equista.claim_review_conflict(actor.id, claim.id)))
    LEFT JOIN equista.current_reports AS item ON item.id = claim.found_report_id
      OR (item.id = entry.report_id AND item.owner_id = actor.id)
    LEFT JOIN LATERAL equista.claim_item_text(claim.id, actor.role = 'Custodian') AS claimed ON true
    ORDER BY entry.created_at DESC, source, entry.id DESC
  `
  return {
    entries: rows.slice(0, INBOX_PAGE_SIZE) as InboxEntry[],
    hasMore: rows.length > INBOX_PAGE_SIZE,
  }
}

export const countUnreadInbox = cache(
  async (actor: string) => {
    const [notifications, matches] = await Promise.all([
      getDatabase()`
      SELECT count(*)::integer AS unread FROM equista.notifications
      WHERE recipient_id = ${actor} AND read_at IS NULL
    `,
      countUnreadMatchAlerts(actor),
    ])
    return Number(notifications[0].unread) + matches
  }
)

export async function readInboxEntry(
  actor: string,
  source: "notification" | "thanks",
  id: string
) {
  if (!isReportId(id)) return null
  const [entry] = await getDatabase()`
    SELECT href FROM equista.mark_inbox_read(${actor}, ${source}, ${id})
  `
  return (entry as { href: string | null } | undefined) ?? null
}

export async function readAllInboxEntries(actor: string) {
  await getDatabase()`SELECT equista.mark_all_inbox_read(${actor})`
}

export type PendingEmailDelivery = {
  notification_id: string
  lease_token: string
  title: string
  email: string | null
}

export async function leaseNotificationEmails(): Promise<PendingEmailDelivery[]> {
  // Resolve only verified identities at delivery. An auth schema or grant error
  // rolls back this statement, including its leases, before any email is sent.
  return (await getDatabase()`
    SELECT pending.notification_id, pending.lease_token, pending.title, identity.email
    FROM equista.lease_notification_emails() AS pending
    JOIN equista.profiles AS profile ON profile.id = pending.recipient_id
    LEFT JOIN neon_auth."user" AS identity
      ON identity.id = pending.recipient_id AND identity."emailVerified" IS TRUE
      AND profile.deleted_at IS NULL
  `) as PendingEmailDelivery[]
}

export async function finishNotificationEmail(
  notificationId: string,
  leaseToken: string,
  result: "sent" | "retry" | "refused" | "failed"
): Promise<boolean> {
  const [row] = await getDatabase()`
      SELECT equista.finish_notification_email(
        ${notificationId}, ${leaseToken}, ${result}
      ) AS finished
    `
  return row.finished === true
}

export type LeasedPushRow = {
  out_notification_id: string
  out_subscription_id: string
  out_lease_token: string
  out_endpoint: string
  out_p256dh: string
  out_auth: string
  out_title: string
}

export async function leasePushDeliveries(): Promise<LeasedPushRow[]> {
  return (await getDatabase()`
    SELECT out_notification_id, out_subscription_id, out_lease_token,
      out_endpoint, out_p256dh, out_auth, out_title
    FROM equista.lease_push_deliveries()
  `) as LeasedPushRow[]
}

export async function finishNotificationPush(
  notificationId: string,
  subscriptionId: string,
  leaseToken: string,
  result: string
): Promise<boolean> {
  const [row] = await getDatabase()`
        SELECT equista.finish_notification_push(
          ${notificationId}, ${subscriptionId}, ${leaseToken}, ${result}
        ) AS finished
      `
  return row.finished === true
}
