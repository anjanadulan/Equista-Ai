import { randomUUID } from "node:crypto"
import Link from "next/link"
import { DeskIntakeForm } from "@/components/workspace/desk-forms"
import { Feedback, PageHeading } from "@/components/workspace/ui"
import { requireViewer } from "@/lib/auth/viewer"
import { listDeskLocations } from "@/lib/desk/repository"
import { getReportTaxonomy } from "@/lib/reports/repository"
import { toCampusInput } from "@/lib/reports/validation"

export default async function Page() {
  const viewer = await requireViewer("/workspace/desk/new", "Custodian")
  const [{ categories, zones }, locations] = await Promise.all([
    getReportTaxonomy(),
    listDeskLocations(viewer.id),
  ])
  return (
    <>
      <Link className="eq-back" href="/workspace/desk">Back to Desk</Link>
      <PageHeading title="Log found item" />
      {locations.some((location) => location.active) ? (
        <DeskIntakeForm id={randomUUID()} categories={categories} zones={zones}
          locations={locations} latest={toCampusInput(new Date())} />
      ) : (
        <Feedback title="Add a storage location first" href="/workspace/desk/locations" linkLabel="Manage storage" />
      )}
    </>
  )
}
