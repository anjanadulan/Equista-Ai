import type { Metadata } from "next"
import { notFound } from "next/navigation"
import { TagPrintButton } from "@/components/workspace/tags-print-button"
import { ActionLink, PageHeading } from "@/components/workspace/ui"
import { requireViewer } from "@/lib/auth/viewer"
import { isReportId } from "@/lib/reports/validation"
import { tagQrSvg } from "@/lib/tags/qr"
import { getPrintableTag, tagsPath } from "@/lib/tags/repository"
import styles from "./sheet.module.css"

export const metadata: Metadata = {
  title: "Print tag sheet · NIBM EquistaAI",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
}

export default async function TagPrintPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  if (!isReportId(id)) notFound()
  const viewer = await requireViewer(`${tagsPath}/${id}/print`)
  let tag
  try {
    tag = await getPrintableTag(viewer.id, id.toLowerCase())
  } catch {
    return <p>The tag sheet is temporarily unavailable.</p>
  }
  if (!tag) notFound()
  const svg = tagQrSvg(tag.url)
  const manualPrefix = new URL(tag.url).host + "/t/"
  return (
    <section className={styles.page}>
      <div className={styles.controls}>
        <PageHeading title="Print tag sheet" detail="Print at actual size and cut along the sticker borders." action={<TagPrintButton />} />
        <ActionLink href={tagsPath} variant="secondary">My tags</ActionLink>
      </div>
      <div className={styles.sheet}>
        {[52, 62, 75].map((size) => (
          <div className={styles.sticker} key={size} style={{ width: size + "mm" }}>
            {/* SVG markup comes only from the QR encoder's numeric coordinates. */}
            <div aria-label="Scan to report this item found" role="img" className={styles.qr} dangerouslySetInnerHTML={{ __html: svg }} />
            <strong>Found this? Scan to return it via NIBM EquistaAI</strong>
            <p className={styles.code}><span>{manualPrefix}</span><br />{tag.code}</p>
          </div>
        ))}
      </div>
    </section>
  )
}
