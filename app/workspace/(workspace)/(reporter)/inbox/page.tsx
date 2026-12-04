import Link from "next/link"
import {
  BellIcon,
  ClipboardTextIcon,
  HeartIcon,
  MagnifyingGlassIcon,
  PackageIcon,
  ShieldCheckIcon,
} from "@phosphor-icons/react/dist/ssr"
import { CommunityPanels } from "@/components/workspace/private-community"
import {
  Action,
  Feedback,
  PageHeading,
  Panel,
  Status,
} from "@/components/workspace/ui"
import { requireViewer } from "@/lib/auth/viewer"
import { thanksPresets } from "@/lib/community/model"
import { getCommunityInbox } from "@/lib/community/repository"
import { countUnreadInbox, listInbox } from "@/lib/notifications/repository"
import { positiveInteger } from "@/lib/reports/validation"
import { markAllInboxRead, markInboxRead } from "./actions"

const inbox = "/workspace/inbox"
const alertDate = new Intl.DateTimeFormat("en-LK", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "Asia/Colombo",
})

function inboxIcon(kind: string) {
  if (kind === "match") return MagnifyingGlassIcon
  if (kind === "return_thanks") return HeartIcon
  if (kind.startsWith("claim_")) return ClipboardTextIcon
  if (kind.startsWith("handover_")) return PackageIcon
  if (kind === "report_hidden" || kind === "report_restored")
    return ShieldCheckIcon
  return BellIcon
}

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{
    page?: string | string[]
    watch?: string | string[]
    unavailable?: string | string[]
  }>
}) {
  const { page: rawPage, unavailable, watch } = await searchParams
  const page = positiveInteger(rawPage) ?? 1
  const pageHref = (target: number) =>
    target === 1 ? inbox : inbox + "?page=" + target
  const viewer = await requireViewer(pageHref(page))
  const isReporter = viewer.role === "Reporter"
  const [{ entries, hasMore }, unread, community] = await Promise.all([
    listInbox(viewer.id, page),
    countUnreadInbox(viewer.id, isReporter),
    isReporter && page === 1
      ? getCommunityInbox(viewer.id)
      : Promise.resolve(null),
  ])

  return (
    <>
      <PageHeading
        title="Inbox"
        action={
          <div className="demo-form-actions">
            <Status tone="pink">{unread + " unread alerts"}</Status>
            {(entries.length > 0 || page > 1) && (
              <form action={markAllInboxRead}>
                <Action type="submit" variant="secondary">
                  Mark all as read
                </Action>
              </form>
            )}
          </div>
        }
      />
      {unavailable === "1" && (
        <p className="demo-form-error" role="status">
          That inbox item is unavailable.
        </p>
      )}
      {entries.length ? (
        <div className="demo-list">
          {entries.map((entry) => {
            const Icon = inboxIcon(entry.kind)
            const at = new Date(entry.at)
            return (
              <Panel
                className="demo-row demo-inbox-row"
                key={entry.source + ":" + entry.id}
              >
                <span
                  className={
                    "demo-row-icon tone-" + (entry.read ? "blue" : "pink")
                  }
                >
                  <Icon size={21} weight="duotone" aria-hidden />
                </span>
                <div className="demo-row-text">
                  <strong>{entry.title}</strong>
                  <p>
                    {entry.preset ? thanksPresets[entry.preset] : entry.body}
                  </p>
                  <small>
                    <time dateTime={at.toISOString()}>
                      {alertDate.format(at)}
                    </time>
                  </small>
                </div>
                <Status>{entry.read ? "Read" : "Unread"}</Status>
                <div className="demo-form-actions">
                  {entry.href && (
                    <form
                      action={markInboxRead.bind(
                        null,
                        entry.source,
                        entry.id,
                        true
                      )}
                    >
                      <Action type="submit" variant="secondary">
                        {entry.source === "match" ? "Open suggestion" : "Open"}
                      </Action>
                    </form>
                  )}
                  {!entry.read && (
                    <form
                      action={markInboxRead.bind(
                        null,
                        entry.source,
                        entry.id,
                        false
                      )}
                    >
                      <Action type="submit" variant="plain">
                        Mark as read
                      </Action>
                    </form>
                  )}
                </div>
              </Panel>
            )
          })}
        </div>
      ) : (
        <Feedback
          title={page === 1 ? "Your inbox is empty" : "No items on this page"}
        />
      )}
      {(page > 1 || hasMore) && (
        <nav className="demo-form-actions" aria-label="Inbox pages">
          {page > 1 && (
            <Link
              className="demo-action demo-action-secondary"
              href={pageHref(page - 1)}
            >
              Previous
            </Link>
          )}
          {hasMore && (
            <Link
              className="demo-action demo-action-secondary"
              href={pageHref(page + 1)}
            >
              Next
            </Link>
          )}
        </nav>
      )}
      {community && (
        <CommunityPanels data={{ ...community, thanks: [] }} notice={watch} />
      )}
    </>
  )
}
