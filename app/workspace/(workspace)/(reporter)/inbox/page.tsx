import Link from "next/link"
import { BellIcon } from "@phosphor-icons/react/dist/ssr"
import {
  Action,
  Feedback,
  PageHeading,
  Panel,
  Status,
} from "@/components/workspace/ui"
import { requireViewer } from "@/lib/auth/viewer"
import {
  countUnreadMatchAlerts,
  listMatchAlerts,
} from "@/lib/matching/repository"
import { positiveInteger } from "@/lib/reports/validation"
import { CommunityPanels } from "@/components/workspace/private-community"
import { getCommunityInbox } from "@/lib/community/repository"
import { markMatchRead } from "./actions"

const inbox = "/workspace/inbox"
const alertDate = new Intl.DateTimeFormat("en-LK", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "Asia/Colombo",
})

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
  const page = typeof rawPage === "string" ? (positiveInteger(rawPage) ?? 1) : 1
  const pageHref = (target: number) =>
    target === 1 ? inbox : inbox + "?page=" + target
  const viewer = await requireViewer(pageHref(page), "Reporter")
  const [{ alerts, hasMore }, unread, community] = await Promise.all([
    listMatchAlerts(viewer.id, page),
    countUnreadMatchAlerts(viewer.id),
    page === 1 ? getCommunityInbox(viewer.id) : Promise.resolve(null),
  ])

  return (
    <>
      <PageHeading
        title="Inbox"
        action={<Status tone="pink">{unread + " unread match alerts"}</Status>}
      />
      {unavailable === "1" && (
        <p className="demo-form-error" role="status">
          That suggestion is unavailable.
        </p>
      )}
      {alerts.length ? (
        <div className="demo-list">
          {alerts.map((alert) => (
            <Panel className="demo-row demo-inbox-row" key={alert.id}>
              <span
                className={
                  "demo-row-icon tone-" + (alert.read ? "blue" : "pink")
                }
              >
                <BellIcon size={21} weight="duotone" aria-hidden />
              </span>
              <div className="demo-row-text">
                <strong>{alert.title}</strong>
                <p>Possible match</p>
                <small>
                  <time dateTime={new Date(alert.at).toISOString()}>
                    {alertDate.format(new Date(alert.at))}
                  </time>
                </small>
              </div>
              <Status>{alert.read ? "Read" : "Unread"}</Status>
              <div className="demo-form-actions">
                <form action={markMatchRead.bind(null, alert.id, true)}>
                  <Action type="submit" variant="secondary">
                    Open suggestion
                  </Action>
                </form>
                {!alert.read && (
                  <form action={markMatchRead.bind(null, alert.id, false)}>
                    <Action type="submit" variant="plain">
                      Mark as read
                    </Action>
                  </form>
                )}
              </div>
            </Panel>
          ))}
        </div>
      ) : (
        <Feedback
          title={page === 1 ? "No match alerts yet" : "No alerts on this page"}
          detail={
            page === 1
              ? "New suggestions for your reports will appear here."
              : undefined
          }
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
      {community && <CommunityPanels data={community} notice={watch} />}
    </>
  )
}
