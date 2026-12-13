import { getTranslator, titled } from "@/lib/i18n/server"
import { randomUUID } from "node:crypto"
import Link from "next/link"
import { redirect } from "next/navigation"
import { DeskLocationForm } from "@/components/workspace/desk-forms"
import { PageHeading, Panel } from "@/components/workspace/ui"
import { requireViewer } from "@/lib/auth/viewer"
import { listDeskLocations } from "@/lib/desk/repository"

export const generateMetadata = titled("nav.deskStorage")

export default async function Page() {
  const { t } = await getTranslator()
  const viewer = await requireViewer("/workspace/desk/locations")
  if (viewer.role !== "Custodian" && viewer.role !== "Administrator")
    redirect("/workspace/access-restricted")
  const locations = await listDeskLocations(viewer.id)

  return (
    <>
      {viewer.role === "Custodian" && <Link className="eq-back" href="/workspace/desk">{t("desk.backToDesk")}</Link>}
      <PageHeading title={t("desk.deskStorage")} />
      <Panel className="eq-form-panel"><DeskLocationForm key={randomUUID()} id={randomUUID()} /></Panel>
      {locations.map((location) => (
        <Panel className="eq-form-panel" key={location.id}>
          {location.active
            ? <DeskLocationForm id={location.id} initialName={location.name} />
            : <p>{location.name} {" "}{t("desk.retired")}</p>}
        </Panel>
      ))}
    </>
  )
}
