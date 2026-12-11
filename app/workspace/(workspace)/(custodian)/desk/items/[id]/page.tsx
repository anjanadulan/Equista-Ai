import { displayValue } from "@/lib/i18n/labels"
import { getTranslator } from "@/lib/i18n/server"
import Link from "next/link"
import { notFound } from "next/navigation"
import { DeskDisposalForm, DeskMoveForm } from "@/components/workspace/desk-forms"
import { PageHeading, Panel, Status } from "@/components/workspace/ui"
import { requireViewer } from "@/lib/auth/viewer"
import { deskDateTime } from "@/lib/desk/dates"
import { getDeskItem, listDeskLocations } from "@/lib/desk/repository"
import { isReportId } from "@/lib/reports/validation"

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const translator = await getTranslator()
  const { t, locale } = translator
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
      <Link className="eq-back" href="/workspace/desk">{t("desk.backToDesk")}</Link>
      <PageHeading title={item.title} detail={item.category + " · " + item.zone}
        action={<Status>{item.held ? t("desk.heldAtDesk") : t("desk.custodyEnded")}</Status>} />
      <Panel>
        <h2>{t("desk.itemDetails")}</h2>
        <p>{item.summary}</p>
        <dl>
          <dt>{t("desk.storageLocation")}</dt><dd>{item.locationName}</dd>
          <dt>{t("desk.received")}</dt><dd>{deskDateTime(item.receivedAt, locale)}</dd>
          <dt>{t("desk.reportStatus")}</dt><dd>{displayValue(translator, item.reportStatus)}</dd>
          {item.handedInBy && <><dt>{t("desk.handedInBy")}</dt><dd>{item.handedInBy}</dd></>}
          {item.details && <><dt>{t("desk.privateDetails")}</dt><dd>{item.details}</dd></>}
        </dl>
      </Panel>
      {item.held && destinations.length > 0 && <DeskMoveForm id={id} locations={destinations} />}
      {item.due && (
        item.ownerId === viewer.id
          ? <Panel><p>{t("desk.anotherCustodianMustRecordThisItemS")}</p></Panel>
          : <DeskDisposalForm id={id} />
      )}
      <Panel>
        <h2>{t("desk.custodyHistory")}</h2>
        <ol className="eq-list">
          {history.map((entry) => (
            <li key={entry.id}>
              <strong>{displayValue(translator, entry.event.charAt(0).toUpperCase() + entry.event.slice(1))}</strong>
              <div>{deskDateTime(entry.at, locale)} · {entry.actor} · {entry.location}</div>
              {entry.note && <p>{entry.note}</p>}
            </li>
          ))}
        </ol>
      </Panel>
    </>
  )
}
