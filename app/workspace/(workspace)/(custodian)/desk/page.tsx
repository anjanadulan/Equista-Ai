import Form from "next/form"
import Link from "next/link"
import { ClockCountdownIcon, PlusIcon } from "@phosphor-icons/react/dist/ssr"
import { SearchChoice } from "@/components/ui/choice-field"
import { Input } from "@/components/ui/text-controls"
import { Action, ActionLink, EmptyState, FilterTabs, MoreLink, PageHeading, Tag } from "@/components/workspace/ui"
import styles from "@/components/workspace/work.module.css"
import { requireViewer } from "@/lib/auth/viewer"
import { deskDateTime } from "@/lib/desk/dates"
import { listDeskItems, listDeskLocations } from "@/lib/desk/repository"
import { getTranslator, titled } from "@/lib/i18n/server"
import { isReportId } from "@/lib/reports/validation"

const base = "/workspace/desk"
/** Fewer items than this fit on one screen, so a search would only be in the way. */
const SEARCH_FROM = 6

export const generateMetadata = titled("nav.desk")

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; location?: string; view?: string }>
}) {
  const { t, locale } = await getTranslator()
  const viewer = await requireViewer(base, "Custodian")
  const { q, location, view: requestedView } = await searchParams
  const view = requestedView === "due" || requestedView === "history" ? requestedView : "held"
  const query = typeof q === "string" ? q.replaceAll("\u0000", "").trim().slice(0, 120) : ""
  const selectedLocation = isReportId(location) ? location : null
  const filtered = Boolean(query || selectedLocation)
  const [{ items, disposalDays }, overdue, locations] = await Promise.all([
    listDeskItems(viewer.id, query, selectedLocation, view),
    listDeskItems(viewer.id, "", null, "due"),
    listDeskLocations(viewer.id),
  ])
  const dueCount = overdue.items.length
  const shelves = Map.groupBy(items, (item) => item.locationId)
  const views = [
    { value: "held", href: base, label: t("desk.viewHere") },
    { value: "due", href: base + "?view=due", label: t("desk.viewDue"), count: dueCount || undefined },
    { value: "history", href: base + "?view=history", label: t("desk.viewLeft") },
  ]
  const intake = (
    <ActionLink href={base + "/new"}>
      <PlusIcon size={18} weight="bold" aria-hidden />{t("dash.takeInItem")}
    </ActionLink>
  )

  return (
    <div className={styles.page}>
      <PageHeading title={t("desk.desk")} detail={t("desk.pageDetail")} action={intake} />

      {view === "held" && dueCount > 0 && !filtered && (
        <section className={`${styles.next} eq-pastel-orange`} aria-labelledby="desk-due">
          <span className={styles.icon} aria-hidden><ClockCountdownIcon size={30} weight="duotone" /></span>
          <div>
            <h2 id="desk-due">{t("desk.dueCount", { count: dueCount })}</h2>
            <p>{t("desk.dueExplain", { count: disposalDays })}</p>
          </div>
          <div className={styles.actions}><ActionLink href={base + "?view=due"}>{t("desk.dueOpen")}</ActionLink></div>
        </section>
      )}

      <div className={styles.toolbar}>
        <FilterTabs label={t("desk.deskViews")} current={view} tabs={views} />
        <MoreLink href={base + "/locations"}>{t("desk.deskStorage")}</MoreLink>
      </div>
      {view === "due" && <p className={styles.note}>{t("desk.dueExplain", { count: disposalDays })}</p>}

      {(items.length > SEARCH_FROM || filtered) && (
        <Form className={styles.search} action={base} key={JSON.stringify([query, selectedLocation, view])}>
          {view !== "held" && <input type="hidden" name="view" value={view} />}
          <div className="eq-field">
            <label htmlFor="desk-search">{t("desk.searchItems")}</label>
            <Input id="desk-search" type="search" name="q" defaultValue={query} maxLength={120} />
          </div>
          <div className="eq-field">
            <label htmlFor="desk-storage-filter">{t("desk.storageLocation")}</label>
            <SearchChoice id="desk-storage-filter" name="location" defaultValue={selectedLocation ?? ""}
              options={[
                { value: "", label: t("desk.allLocations") },
                ...locations.map(({ id, name, active }) => ({ value: id, label: active ? name : t("desk.nameNotUsed", { name }) })),
              ]} />
          </div>
          <Action type="submit" variant="secondary">{t("desk.search")}</Action>
        </Form>
      )}

      {items.length === 0 ? (
        filtered ? (
          <EmptyState title={t("desk.noItemsFound")} detail={t("desk.noItemsFoundDetail")}
            action={<ActionLink variant="secondary" href={view === "held" ? base : base + "?view=" + view}>{t("desk.showAll")}</ActionLink>} />
        ) : view === "due" ? (
          <EmptyState art="done" title={t("desk.noDue")} detail={t("desk.noDueDetail")} />
        ) : (
          <EmptyState art="box" title={t(view === "held" ? "desk.empty" : "desk.noneLeft")}
            detail={t(view === "held" ? "desk.emptyDetail" : "desk.noneLeftDetail")} />
        )
      ) : (
        <div className={styles.shelves}>
          {[...shelves].map(([locationId, shelf]) => (
            <section key={locationId} className={styles.shelf} aria-labelledby={"shelf-" + locationId}>
              <header>
                <h2 id={"shelf-" + locationId} className={styles.title}>{shelf[0].locationName}</h2>
                <p>{t("desk.itemCount", { count: shelf.length })}</p>
              </header>
              <ul className={styles.items}>
                {shelf.map((item) => (
                  <li key={item.id}>
                    <Link
                      href={base + "/items/" + item.id}
                      data-due={item.due || undefined}
                      className={styles.item}
                    >
                      <strong>{item.title}</strong>
                      {item.due ? <Tag tone="orange">{t("dash.heldTooLong")}</Tag>
                        : item.claimStatus === "Approved" ? <Tag tone="mint">{t("dash.readyForHandover")}</Tag>
                          : item.claimStatus === "Pending" ? <Tag tone="pink">{t("desk.claimWaiting")}</Tag> : null}
                      <span className={styles.itemDays}>
                        {item.held ? (
                          <>
                            {item.days < 1 ? t("desk.arrivedToday") : t("desk.hereFor", { count: item.days })}
                            <span className={styles.bar} aria-hidden>
                              <span style={{ width: Math.min(100, Math.max(4, (100 * item.days) / disposalDays)) + "%" }} />
                            </span>
                          </>
                        ) : t("desk.receivedAt", { date: deskDateTime(item.receivedAt, locale) })}
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      )}
    </div>
  )
}
