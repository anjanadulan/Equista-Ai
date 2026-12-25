import { randomUUID } from "node:crypto"
import Link from "next/link"
import { redirect } from "next/navigation"
import { ArrowLeftIcon, CaretDownIcon } from "@phosphor-icons/react/dist/ssr"
import { LocationRow, NewLocationForm } from "@/components/workspace/desk-forms"
import { EmptyState, PageHeading } from "@/components/workspace/ui"
import styles from "@/components/workspace/work.module.css"
import { requireViewer } from "@/lib/auth/viewer"
import { listDeskLocations } from "@/lib/desk/repository"
import { getTranslator, titled } from "@/lib/i18n/server"

export const generateMetadata = titled("nav.deskStorage")

export default async function Page() {
  const { t } = await getTranslator()
  const viewer = await requireViewer("/workspace/desk/locations")
  if (viewer.role !== "Custodian" && viewer.role !== "Administrator")
    redirect("/workspace/access-restricted")
  const locations = await listDeskLocations(viewer.id)
  const used = locations.filter(({ active }) => active)
  const unused = locations.filter(({ active }) => !active)
  const newId = randomUUID()

  return (
    <div className={styles.page}>
      {viewer.role === "Custodian" && <Link className="eq-back" href="/workspace/desk"><ArrowLeftIcon size={16} aria-hidden />{t("desk.backToDesk")}</Link>}
      <PageHeading title={t("desk.deskStorage")} detail={t("desk.storageDetail")} />
      <section className={styles.card} aria-labelledby="add-place">
        <h2 id="add-place">{t("dash.needStorage")}</h2>
        <NewLocationForm key={newId} id={newId} />
      </section>
      {used.length ? (
        <ul className={styles.rows} data-columns="2" aria-label={t("desk.deskStorage")}>
          {used.map((location) => <LocationRow key={location.id + location.name} location={location} />)}
        </ul>
      ) : (
        <EmptyState compact art="box" title={t("desk.noStorage")} detail={t("dash.needStorageDetail")} />
      )}
      {unused.length > 0 && (
        <details className={styles.more}>
          <summary>{t("desk.notUsedCount", { count: unused.length })}<CaretDownIcon className={styles.caret} size={16} aria-hidden /></summary>
          <ul className={styles.rows} data-columns="2">
            {unused.map((location) => <LocationRow key={location.id} location={location} />)}
          </ul>
        </details>
      )}
    </div>
  )
}
