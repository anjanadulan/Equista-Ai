import { getTranslator, titled } from "@/lib/i18n/server"
import Form from "next/form"
import Link from "next/link"
import { Action, ActionLink, Feedback, PageHeading, Panel, PastelCard, RowLink, Tag } from "@/components/workspace/ui"
import { ClockIcon, MapPinIcon, PackageIcon, PlusIcon } from "@phosphor-icons/react/dist/ssr"
import { SearchChoice } from "@/components/ui/choice-field"
import { Input } from "@/components/ui/text-controls"
import { MotionList } from "@/components/ui/motion-list"
import { requireViewer } from "@/lib/auth/viewer"
import { deskDateTime } from "@/lib/desk/dates"
import { listDeskItems, listDeskLocations } from "@/lib/desk/repository"
import { isReportId } from "@/lib/reports/validation"
import "@/components/workspace/operations.css"

const base = "/workspace/desk"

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
  const [{ items, disposalDays }, locations] = await Promise.all([
    listDeskItems(viewer.id, query, selectedLocation, view),
    listDeskLocations(viewer.id),
  ])
  const groups = new Map<string, typeof items>()
  for (const item of items) {
    const group = groups.get(item.locationId)
    if (group) group.push(item)
    else groups.set(item.locationId, [item])
  }

  return (
    <>
      <PageHeading title={t("desk.desk")} detail={t("desk.logAndTrackFoundItemsHeldBy")}
        action={<ActionLink href={base + "/new"}><PlusIcon size={18} aria-hidden />{t("desk.logFoundItem")}</ActionLink>} />
      <div className="eq-operations-toolbar">
        <div className="eq-operations-tabs">
          <nav className="eq-segmented" aria-label={t("desk.deskViews")}>
            <Link href={base} aria-current={view === "held" ? "page" : undefined}>{t("desk.heldItems")}</Link>
            <Link href={base + "?view=due"} aria-current={view === "due" ? "page" : undefined}>{t("desk.dueForDisposal")}</Link>
            <Link href={base + "?view=history"} aria-current={view === "history" ? "page" : undefined}>{t("desk.pastCustody")}</Link>
          </nav>
        </div>
        <ActionLink variant="secondary" href={base + "/locations"}>{t("desk.manageStorage")}</ActionLink>
      </div>
      <Panel className="eq-operations-card">
        <Form className="eq-filter-toolbar eq-filters eq-desk-filters" action={base} key={JSON.stringify([query, selectedLocation, view])}>
          <input type="hidden" name="view" value={view} />
          <div className="eq-field">
            <label htmlFor="desk-search">{t("desk.searchItems")}</label>
            <Input id="desk-search" type="search" name="q" defaultValue={query} maxLength={120} />
          </div>
          <div className="eq-field">
            <label htmlFor="desk-storage-filter">{t("desk.storageLocation")}</label>
            <SearchChoice id="desk-storage-filter" name="location" defaultValue={selectedLocation ?? ""}
              options={[
                { value: "", label: t("desk.allLocations") },
                ...locations.map((location) => ({ value: location.id, label: location.name + (location.active ? "" : t("desk.retired2")) })),
              ]} />
          </div>
          <div><Action type="submit" variant="secondary">{t("desk.filterItems")}</Action></div>
        </Form>
      </Panel>
      {view === "due" && <p className="eq-helper">{t("desk.dueAfter", { count: disposalDays })}</p>}
      <MotionList className="eq-operations-list"
        empty={<Feedback title={view === "due" ? t("desk.noItemsDueForDisposal") : t("desk.noItemsFound")} />}
      >
        {[...groups.entries()].map(([locationId, items]) => (
          <Panel key={locationId} className="eq-operations-card eq-operations-group">
            <h2><MapPinIcon size={21} weight="duotone" aria-hidden />{items[0].locationName}</h2>
            <MotionList>
              {items.map((item) => (
                <RowLink key={item.id} href={base + "/items/" + item.id}>
                  <PastelCard tone={item.due ? "orange" : "mint"} className="eq-operations-icon"><PackageIcon size={23} weight="duotone" aria-hidden /></PastelCard>
                  <span className="eq-row-text">
                    <strong>{item.title}</strong>
                    <small className="eq-operations-meta"><ClockIcon size={15} aria-hidden />{t("desk.receivedAt", { date: deskDateTime(item.receivedAt, locale) })}</small>
                  </span>
                  {item.due && <Tag tone="orange">{t("desk.dueForDisposal")}</Tag>}
                </RowLink>
              ))}
            </MotionList>
          </Panel>
        ))}
      </MotionList>
    </>
  )
}
