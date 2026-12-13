import { getTranslator, titled } from "@/lib/i18n/server"
import { randomUUID } from "node:crypto"
import Link from "next/link"
import { DeskIntakeForm } from "@/components/workspace/desk-forms"
import { FormPageLayout } from "@/components/workspace/form-page-layout"
import { Feedback, PageHeading } from "@/components/workspace/ui"
import { requireViewer } from "@/lib/auth/viewer"
import { listDeskLocations } from "@/lib/desk/repository"
import { getReportTaxonomy } from "@/lib/reports/repository"
import { toCampusInput } from "@/lib/reports/validation"

export const generateMetadata = titled("desk.logFoundItem")

export default async function Page() {
  const { t } = await getTranslator()
  const viewer = await requireViewer("/workspace/desk/new", "Custodian")
  const [{ categories, zones }, locations] = await Promise.all([
    getReportTaxonomy(),
    listDeskLocations(viewer.id),
  ])
  return (
    <FormPageLayout>
      <Link className="eq-back" href="/workspace/desk">{t("desk.backToDesk")}</Link>
      <PageHeading title={t("desk.logFoundItem")} />
      {locations.some((location) => location.active) ? (
        <DeskIntakeForm id={randomUUID()} categories={categories} zones={zones}
          locations={locations} latest={toCampusInput(new Date())} />
      ) : (
        <Feedback title={t("desk.addAStorageLocationFirst")} href="/workspace/desk/locations" linkLabel={t("desk.manageStorage")} />
      )}
    </FormPageLayout>
  )
}
