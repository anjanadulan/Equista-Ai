import Link from "next/link"
import { Action, ActionLink, Feedback, PageHeading, Panel, RowLink, Status } from "@/components/workspace/ui"
import { Input } from "@/components/ui/text-controls"
import { requireViewer } from "@/lib/auth/viewer"
import { deskDateTime } from "@/lib/desk/dates"
import { listDeskItems, listDeskLocations } from "@/lib/desk/repository"
import { isReportId } from "@/lib/reports/validation"

const base = "/workspace/desk"

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; location?: string; view?: string }>
}) {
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
      <PageHeading title="Desk" detail="Log and track found items held by campus staff."
        action={<ActionLink href={base + "/new"}>Log found item</ActionLink>} />
      <nav className="eq-form-actions" aria-label="Desk views">
        <Link className="eq-back" href={base} aria-current={view === "held" ? "page" : undefined}>Held items</Link>
        <Link className="eq-back" href={base + "?view=due"} aria-current={view === "due" ? "page" : undefined}>Due for disposal</Link>
        <Link className="eq-back" href={base + "?view=history"} aria-current={view === "history" ? "page" : undefined}>Past custody</Link>
        <Link className="eq-back" href={base + "/locations"}>Manage storage</Link>
      </nav>
      <Panel className="eq-form-panel">
        <form className="eq-form eq-form-grid" action={base}>
          <input type="hidden" name="view" value={view} />
          <div className="eq-field">
            <label htmlFor="desk-search">Search items</label>
            <Input id="desk-search" type="search" name="q" defaultValue={query} maxLength={120} />
          </div>
          <div className="eq-field">
            <label htmlFor="desk-storage-filter">Storage location</label>
            <select id="desk-storage-filter" name="location" defaultValue={selectedLocation ?? ""}>
              <option value="">All locations</option>
              {locations.map((location) => (
                <option key={location.id} value={location.id}>{location.name}{location.active ? "" : " (retired)"}</option>
              ))}
            </select>
          </div>
          <div><Action type="submit" variant="secondary">Filter items</Action></div>
        </form>
      </Panel>
      {view === "due" && <p className="eq-helper">Items held at least {disposalDays} days without an active claim.</p>}
      {items.length === 0 && (
        <Feedback title={view === "due" ? "No items due for disposal" : "No items found"} />
      )}
      {[...groups.entries()].map(([locationId, items]) => (
        <Panel key={locationId}>
          <h2>{items[0].locationName}</h2>
          <div className="eq-list">
            {items.map((item) => (
              <RowLink key={item.id} href={base + "/items/" + item.id}>
                <span className="eq-row-text">
                  <strong>{item.title}</strong>
                  <small>Received {deskDateTime(item.receivedAt)}</small>
                </span>
                {item.due && <Status>Due for disposal</Status>}
              </RowLink>
            ))}
          </div>
        </Panel>
      ))}
    </>
  )
}
