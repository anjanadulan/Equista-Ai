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
  preset: ThanksPreset | null
  at: string
  read: boolean
}

export async function listInbox(actor: string, page: number) {
  const rows = await getDatabase()`
    SELECT id, source, kind, title, body, href, preset, created_at::text AS at,
      read_at IS NOT NULL AS read
    FROM equista.inbox_entries
    WHERE recipient_id = ${actor}
    ORDER BY created_at DESC, source, id DESC
    LIMIT ${INBOX_PAGE_SIZE + 1} OFFSET ${(page - 1) * INBOX_PAGE_SIZE}
  `
  return {
    entries: rows.slice(0, INBOX_PAGE_SIZE) as InboxEntry[],
    hasMore: rows.length > INBOX_PAGE_SIZE,
  }
}

export const countUnreadInbox = cache(
  async (actor: string, includeMatches: boolean) => {
    const [notifications, matches] = await Promise.all([
      getDatabase()`
      SELECT count(*)::integer AS unread FROM equista.notifications
      WHERE recipient_id = ${actor} AND read_at IS NULL
    `,
      includeMatches ? countUnreadMatchAlerts(actor) : Promise.resolve(0),
    ])
    return Number(notifications[0].unread) + matches
  }
)

export async function hasNotifications(actor: string) {
  const [row] = await getDatabase()`
    SELECT EXISTS (SELECT 1 FROM equista.notifications WHERE recipient_id = ${actor}) AS present
  `
  return row.present === true
}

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
