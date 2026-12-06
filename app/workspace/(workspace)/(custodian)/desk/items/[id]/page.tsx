import Link from "next/link"
import { notFound } from "next/navigation"
import { DeskDisposalForm, DeskMoveForm } from "@/components/workspace/desk-forms"
import { PageHeading, Panel, Status } from "@/components/workspace/ui"
import { requireViewer } from "@/lib/auth/viewer"
import { deskDateTime } from "@/lib/desk/dates"
import { getDeskItem, listDeskLocations } from "@/lib/desk/repository"
import { isReportId } from "@/lib/reports/validation"

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const viewer = await requireViewer("/workspace/desk/items/" + encodeURIComponent(id), "Custodian")
  if (!isReportId(id)) notFound()
  const [record, locations] = await Promise.all([
    getDeskItem(viewer.id, id), listDeskLocations(viewer.id),
  ])
  if (!record) notFound()
  const { item, history } = record
  const destinations = locations.filter((location) => location.active && location.id !== item.locationId)
  return (
    <>
      <Link className="eq-back" href="/workspace/desk">Back to Desk</Link>
      <PageHeading title={item.title} detail={item.category + " · " + item.zone}
        action={<Status>{item.held ? "Held at desk" : "Custody ended"}</Status>} />
      <Panel>
        <h2>Item details</h2>
        <p>{item.summary}</p>
        <dl>
          <dt>Storage location</dt><dd>{item.locationName}</dd>
          <dt>Received</dt><dd>{deskDateTime(item.receivedAt)}</dd>
          <dt>Report status</dt><dd>{item.reportStatus}</dd>
          {item.handedInBy && <><dt>Handed in by</dt><dd>{item.handedInBy}</dd></>}
          {item.details && <><dt>Private details</dt><dd>{item.details}</dd></>}
        </dl>
      </Panel>
      {item.held && destinations.length > 0 && <DeskMoveForm id={id} locations={destinations} />}
      {item.due && (
        item.ownerId === viewer.id
          ? <Panel><p>Another custodian must record this item’s disposal or donation.</p></Panel>
          : <DeskDisposalForm id={id} />
      )}
      <Panel>
        <h2>Custody history</h2>
        <ol className="eq-list">
          {history.map((entry) => (
            <li key={entry.id}>
              <strong>{entry.event.charAt(0).toUpperCase() + entry.event.slice(1)}</strong>
              <div>{deskDateTime(entry.at)} · {entry.actor} · {entry.location}</div>
              {entry.note && <p>{entry.note}</p>}
            </li>
          ))}
        </ol>
      </Panel>
    </>
  )
}
