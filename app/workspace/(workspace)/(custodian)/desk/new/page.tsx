import { randomUUID } from "node:crypto"
import Link from "next/link"
import { ArrowLeftIcon, CheckCircleIcon, XCircleIcon } from "@phosphor-icons/react/dist/ssr"
import { DeskIntakeForm } from "@/components/workspace/desk-forms"
import { ActionLink, EmptyState, PageHeading } from "@/components/workspace/ui"
import styles from "@/components/workspace/work.module.css"
import { requireViewer } from "@/lib/auth/viewer"
import { listDeskLocations } from "@/lib/desk/repository"
import { getTranslator, titled } from "@/lib/i18n/server"
import { getReportTaxonomy } from "@/lib/reports/repository"
import { toCampusInput } from "@/lib/reports/validation"

export const generateMetadata = titled("dash.takeInItem")

export default async function Page({ searchParams }: {
  searchParams: Promise<{ place?: string | string[] }>
}) {
  const { t } = await getTranslator()
  const viewer = await requireViewer("/workspace/desk/new", "Custodian")
  const [{ categories, zones }, locations, { place }] = await Promise.all([
    getReportTaxonomy(),
    listDeskLocations(viewer.id),
    searchParams,
  ])
  const id = randomUUID()
  return (
    <div className={styles.page}>
      <Link className="eq-back" href="/workspace/desk"><ArrowLeftIcon size={16} aria-hidden />{t("desk.backToDesk")}</Link>
      <PageHeading title={t("dash.takeInItem")} detail={t("desk.intakeDetail")} />
      {locations.some((location) => location.active) ? (
        <div className={styles.split}>
          <div>
            <DeskIntakeForm key={id} id={id} categories={categories} zones={zones} locations={locations}
              latest={toCampusInput(new Date())} place={typeof place === "string" ? place : undefined} />
          </div>
          <div>
            <section className={styles.card} aria-labelledby="intake-secret">
              <h2 id="intake-secret">{t("desk.keepSecretTitle")}</h2>
              <p>{t("desk.keepSecretDetail")}</p>
            </section>
            <section className={styles.card} aria-labelledby="intake-advice">
              <h2 id="intake-advice">{t("desk.publicTitle")}</h2>
              <ul className={styles.rules}>
                <li><CheckCircleIcon size={22} weight="fill" aria-hidden />{t("desk.publicYes")}</li>
                <li><XCircleIcon size={22} weight="fill" data-no aria-hidden />{t("desk.publicNo1")}</li>
                <li><XCircleIcon size={22} weight="fill" data-no aria-hidden />{t("desk.publicNo2")}</li>
              </ul>
            </section>
          </div>
        </div>
      ) : (
        <EmptyState art="box" title={t("desk.addAStorageLocationFirst")} detail={t("desk.addStorageFirstDetail")}
          action={<ActionLink href="/workspace/desk/locations">{t("dash.needStorage")}</ActionLink>} />
      )}
    </div>
  )
}
