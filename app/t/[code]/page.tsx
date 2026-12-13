import { getTranslator } from "@/lib/i18n/server"
import type { Metadata } from "next"
import { TagFindingForm } from "@/components/workspace/tags-forms"
import { ActionLink, FormHeader, PageHeading, Panel } from "@/components/workspace/ui"
import { signInFor } from "@/lib/auth/policy"
import { readViewer } from "@/lib/auth/viewer"
import { getReportTaxonomy } from "@/lib/reports/repository"
import { toCampusInput } from "@/lib/reports/validation"
import { normalizeTagCode } from "@/lib/tags/input"
import { isTagActive, scanTag } from "@/lib/tags/repository"
import "../../workspace/workspace.css"
import styles from "./scan.module.css"
import { submitTagFinding } from "./actions"

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getTranslator()
  return {
  title: { absolute: t("tags.foundATaggedItemNibmEquistaai") },
  robots: { index: false, follow: false },
  referrer: "no-referrer",
}
}

export default async function ScanTagPage({ params }: { params: Promise<{ code: string }> }) {
  const { t } = await getTranslator()
  const code = normalizeTagCode((await params).code)
  const { viewer, status } = code ? await readViewer() : { viewer: null, status: null }
  let content

  if (!code || (!viewer && !(await isTagActive(code)))) {
    content = <p>{t("tags.thisTagIsNoLongerActive")}</p>
  } else if (!viewer) {
    content = (
      <>
        <p>{t("tags.thisEquistaaiTagHelpsReturnBelongingsFound")}</p>
        {status === "ineligible" ? (
          <ActionLink href="/workspace/access-restricted">{t("tags.checkCampusAccountAccess")}</ActionLink>
        ) : (
          <ActionLink href={signInFor("/t/" + code)}>{t("tags.signInWithACampusAccount")}</ActionLink>
        )}
      </>
    )
  } else {
    const tag = await scanTag(viewer.id, code)
    if (!tag) {
      content = <p>{t("tags.thisTagIsNoLongerActive")}</p>
    } else {
      const { zones } = await getReportTaxonomy()
      content = (
        <>
          <FormHeader title={tag.label} description={tag.categoryName} />
          <TagFindingForm
            action={submitTagFinding.bind(null, code)}
            zones={zones.filter((zone) => zone.active)}
            now={toCampusInput(new Date())}
          />
        </>
      )
    }
  }

  return (
    <div className="eq-theme">
      <main className={styles.scan}>
        <PageHeading title={t("tags.foundATaggedItem")} />
        <Panel className={viewer && code ? "eq-form-panel" : "eq-detail-panel"}>{content}</Panel>
      </main>
    </div>
  )
}
