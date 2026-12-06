import type { Metadata } from "next"
import { TagFindingForm } from "@/components/workspace/tags-forms"
import { ActionLink, PageHeading, Panel } from "@/components/workspace/ui"
import { signInFor } from "@/lib/auth/policy"
import { readViewer } from "@/lib/auth/viewer"
import { getReportTaxonomy } from "@/lib/reports/repository"
import { toCampusInput } from "@/lib/reports/validation"
import { normalizeTagCode } from "@/lib/tags/input"
import { isTagActive, scanTag } from "@/lib/tags/repository"
import "../../workspace/workspace.css"
import styles from "./scan.module.css"
import { submitTagFinding } from "./actions"

export const metadata: Metadata = {
  title: "Found a tagged item · NIBM EquistaAI",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
}

export default async function ScanTagPage({ params }: { params: Promise<{ code: string }> }) {
  const code = normalizeTagCode((await params).code)
  const { viewer, status } = code ? await readViewer() : { viewer: null, status: null }
  let content

  if (!code || (!viewer && !(await isTagActive(code)))) {
    content = <p>This tag is no longer active.</p>
  } else if (!viewer) {
    content = (
      <>
        <p>This EquistaAI tag helps return belongings found on campus. Sign in with your verified NIBM campus account to report the item.</p>
        {status === "ineligible" ? (
          <ActionLink href="/workspace/access-restricted">Check campus account access</ActionLink>
        ) : (
          <ActionLink href={signInFor("/t/" + code)}>Sign in with a campus account</ActionLink>
        )}
      </>
    )
  } else {
    const tag = await scanTag(viewer.id, code)
    if (!tag) {
      content = <p>This tag is no longer active.</p>
    } else {
      const { zones } = await getReportTaxonomy()
      content = (
        <>
          <h2>{tag.label}</h2>
          <p>{tag.categoryName}</p>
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
        <PageHeading title="Found a tagged item?" />
        <Panel className="eq-detail-panel">{content}</Panel>
      </main>
    </div>
  )
}
