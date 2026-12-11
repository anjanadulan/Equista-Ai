import { inboxCopy } from "@/lib/i18n/notifications"
import { getTranslator } from "@/lib/i18n/server"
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
import { getCommunityInbox } from "@/lib/community/repository"
import { countUnreadInbox, listInbox } from "@/lib/notifications/repository"
import { positiveInteger } from "@/lib/reports/validation"
import { markAllInboxRead, markInboxRead } from "./actions"

const inbox = "/workspace/inbox"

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
  const translator = await getTranslator()
  const { t, date } = translator
  const { page: rawPage, unavailable, watch } = await searchParams
  const page = positiveInteger(rawPage) ?? 1
  const pageHref = (target: number) =>
    target === 1 ? inbox : inbox + "?page=" + target
  const viewer = await requireViewer(pageHref(page))
  const [{ entries, hasMore }, unread, community] = await Promise.all([
    listInbox(viewer.id, page),
    countUnreadInbox(viewer.id),
    page === 1
      ? getCommunityInbox(viewer.id)
      : Promise.resolve(null),
  ])

  return (
    <>
      <PageHeading
        title={t("inbox.inbox")}
        action={
          <div className="eq-form-actions">
            <Status tone="pink">{t("inbox.unreadAlertCount", { count: unread })}</Status>
            {(entries.length > 0 || page > 1) && (
              <form action={markAllInboxRead}>
                <Action type="submit" variant="secondary">
                  {t("inbox.markAllAsRead")}
                </Action>
              </form>
            )}
          </div>
        }
      />
      {unavailable === "1" && (
        <p className="eq-form-error" role="status">
          {t("inbox.thatInboxItemIsUnavailable")}
        </p>
      )}
      {entries.length ? (
        <div className="eq-list">
          {entries.map((entry) => {
            const Icon = inboxIcon(entry.kind)
            const at = new Date(entry.at)
            const copy = inboxCopy(translator, entry)
            return (
              <Panel
                className="eq-row eq-inbox-row"
                key={entry.source + ":" + entry.id}
              >
                <span
                  className={
                    "eq-row-icon tone-" + (entry.read ? "blue" : "pink")
                  }
                >
                  <Icon size={21} weight="duotone" aria-hidden />
                </span>
                <div className="eq-row-text">
                  <strong>{copy.title}</strong>
                  <p>
                    {copy.body}
                  </p>
                  <small>
                    <time dateTime={at.toISOString()}>
                      {date(at, { dateStyle: "medium", timeStyle: "short" })}
                    </time>
                  </small>
                </div>
                <Status>{entry.read ? t("inbox.read") : t("inbox.unread")}</Status>
                <div className="eq-form-actions">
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
                        {entry.source === "match" ? t("inbox.openSuggestion") : t("inbox.open")}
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
                        {t("inbox.markAsRead")}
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
          title={page === 1 ? t("inbox.yourInboxIsEmpty") : t("inbox.noItemsOnThisPage")}
        />
      )}
      {(page > 1 || hasMore) && (
        <nav className="eq-form-actions" aria-label={t("inbox.inboxPages")}>
          {page > 1 && (
            <Link
              className="eq-action eq-action-secondary"
              href={pageHref(page - 1)}
            >
              {t("inbox.previous")}
            </Link>
          )}
          {hasMore && (
            <Link
              className="eq-action eq-action-secondary"
              href={pageHref(page + 1)}
            >
              {t("inbox.next")}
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
