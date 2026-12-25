import {
  BellIcon,
  CheckIcon,
  ClipboardTextIcon,
  EyeSlashIcon,
  HeartIcon,
  MagnifyingGlassIcon,
  PackageIcon,
  TagIcon,
} from "@phosphor-icons/react/dist/ssr"
import type { Icon } from "@phosphor-icons/react"
import { MotionList } from "@/components/ui/motion-list"
import styles from "@/components/workspace/inbox.module.css"
import { Action, ActionLink, Callout, EmptyState, PageHeading, type PastelTone } from "@/components/workspace/ui"
import { WatchlistPanel } from "@/components/workspace/watchlist-panel"
import work from "@/components/workspace/work.module.css"
import { requireViewer } from "@/lib/auth/viewer"
import { getCommunityInbox } from "@/lib/community/repository"
import { inboxCopy } from "@/lib/i18n/notifications"
import { getTranslator, titled } from "@/lib/i18n/server"
import { countUnreadInbox, listInbox } from "@/lib/notifications/repository"
import { localizePhotoOnly } from "@/lib/reports/photo-first"
import { positiveInteger } from "@/lib/reports/validation"
import { markAllInboxRead, markInboxRead } from "./actions"

const inbox = "/workspace/inbox"

function look(kind: string): { icon: Icon; tone: PastelTone } {
  if (kind === "match") return { icon: MagnifyingGlassIcon, tone: "lavender" }
  if (kind === "return_thanks") return { icon: HeartIcon, tone: "pink" }
  if (kind === "tag_found") return { icon: TagIcon, tone: "mint" }
  if (kind.startsWith("claim_approved") || kind.startsWith("item_") || kind.startsWith("handover_")) return { icon: PackageIcon, tone: "mint" }
  if (kind.startsWith("claim_")) return { icon: ClipboardTextIcon, tone: "orange" }
  if (kind === "report_hidden") return { icon: EyeSlashIcon, tone: "orange" }
  return { icon: BellIcon, tone: "lavender" }
}

export const generateMetadata = titled("nav.inbox")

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
    getCommunityInbox(viewer.id),
  ])
  const day = (value: Date) => date(value, { dateStyle: "short", timeZone: "Asia/Colombo" })
  const now = day(new Date())
  const groups = Map.groupBy(entries, (entry) =>
    day(new Date(entry.at)) === now ? "inbox.today" as const : "inbox.earlier" as const
  )

  return (
    <div className={work.page}>
      <PageHeading
        title={t("inbox.inbox")}
        detail={unread > 0 ? t("inbox.unreadAlertCount", { count: unread }) : t("inbox.allRead")}
        action={unread > 0 && (
          <form action={markAllInboxRead}>
            <Action type="submit" variant="secondary"><CheckIcon size={18} aria-hidden />{t("inbox.markAllAsRead")}</Action>
          </form>
        )}
      />
      {unavailable === "1" && <Callout tone="warning" live title={t("inbox.thatInboxItemIsUnavailable")} />}
      <div className={work.split}>
        <div>
          {entries.length === 0 ? (
            page === 1 ? (
              <EmptyState art="inbox" title={t("inbox.yourInboxIsEmpty")} detail={t("inbox.emptyDetail")}
                action={<ActionLink variant="secondary" href="/workspace/search">{t("search.exploreItems")}</ActionLink>} />
            ) : (
              <EmptyState art="inbox" title={t("inbox.noItemsOnThisPage")}
                action={<ActionLink variant="secondary" href={inbox}>{t("inbox.inbox")}</ActionLink>} />
            )
          ) : (
            <div className={styles.groups}>
              {[...groups].map(([title, messages]) => (
                <section key={title} className={styles.group} aria-labelledby={title}>
                  <h2 id={title}>{t(title)}</h2>
                  <MotionList className={styles.list}>
                    {messages.map((entry) => {
                      const { icon: KindIcon, tone } = look(entry.kind)
                      const at = new Date(entry.at)
                      const copy = inboxCopy(translator, entry)
                      return (
                        <article key={entry.source + ":" + entry.id} data-unread={entry.read ? undefined : ""}
                          className={`${styles.message} eq-pastel-${tone}`}>
                          <span className={styles.icon} aria-hidden><KindIcon size={26} weight={entry.read ? "regular" : "duotone"} /></span>
                          <div className={styles.copy}>
                            <h3>{copy.title}{!entry.read && <span className={styles.new}>{t("inbox.unread")}</span>}</h3>
                            {entry.itemTitle && (
                              <strong>{localizePhotoOnly({ title: entry.itemTitle, summary: entry.itemSummary }, t).title}</strong>
                            )}
                            <p>{copy.body}</p>
                            <time dateTime={at.toISOString()}>
                              {date(at, title === "inbox.today"
                                ? { timeStyle: "short", timeZone: "Asia/Colombo" }
                                : { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Colombo" })}
                            </time>
                          </div>
                          <div className={styles.actions}>
                            {entry.href && (
                              <form action={markInboxRead.bind(null, entry.source, entry.id, true)}>
                                <Action type="submit" variant={entry.read ? "plain" : "primary"}>{copy.action}</Action>
                              </form>
                            )}
                            {!entry.read && (
                              <form action={markInboxRead.bind(null, entry.source, entry.id, false)}>
                                <button type="submit" className={styles.tick} title={t("inbox.markAsRead")}
                                  aria-label={t("inbox.markItemAsRead", { title: copy.title })}>
                                  <CheckIcon size={20} weight="bold" aria-hidden />
                                </button>
                              </form>
                            )}
                          </div>
                        </article>
                      )
                    })}
                  </MotionList>
                </section>
              ))}
            </div>
          )}
          {(page > 1 || hasMore) && (
            <nav className={work.actions} aria-label={t("inbox.inboxPages")}>
              {page > 1 && <ActionLink variant="secondary" href={pageHref(page - 1)}>{t("inbox.previous")}</ActionLink>}
              {hasMore && <ActionLink variant="secondary" href={pageHref(page + 1)}>{t("inbox.next")}</ActionLink>}
            </nav>
          )}
        </div>
        <div>
          <WatchlistPanel watch={community.watch} suggestions={community.suggestions}
            categories={community.categories} zones={community.zones} notice={watch} />
        </div>
      </div>
    </div>
  )
}
