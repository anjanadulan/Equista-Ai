import { getTranslator } from "@/lib/i18n/server"
import type { Metadata } from "next"
import Link from "next/link"
import { notFound } from "next/navigation"
import { ArrowLeftIcon } from "@phosphor-icons/react/dist/ssr"
import { TagPrintButton } from "@/components/workspace/tags-print-button"
import { ActionLink, EmptyState, PageHeading } from "@/components/workspace/ui"
import work from "@/components/workspace/work.module.css"
import { requireViewer } from "@/lib/auth/viewer"
import { isReportId } from "@/lib/reports/validation"
import { tagQrSvg } from "@/lib/tags/qr"
import { getPrintableTag, tagsPath } from "@/lib/tags/repository"
import styles from "./sheet.module.css"

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getTranslator()
  return {
  title: { absolute: t("tags.printTagSheetNibmEquistaai") },
  robots: { index: false, follow: false },
  referrer: "no-referrer",
}
}

export default async function TagPrintPage({ params }: { params: Promise<{ id: string }> }) {
  const { t } = await getTranslator()
  const { id } = await params
  if (!isReportId(id)) notFound()
  const viewer = await requireViewer(`${tagsPath}/${id}/print`)
  let tag
  try {
    tag = await getPrintableTag(viewer.id, id.toLowerCase())
  } catch {
    return (
      <EmptyState title={t("tags.theTagSheetIsTemporarilyUnavailable")}
        action={<ActionLink variant="secondary" href={tagsPath}>{t("tags.myTags")}</ActionLink>} />
    )
  }
  if (!tag) notFound()
  const svg = tagQrSvg(tag.url)
  const manualPrefix = new URL(tag.url).host + "/t/"
  return (
    <section className={styles.page}>
      <div className={`${styles.controls} ${work.page}`}>
        <Link className="eq-back" href={tagsPath}><ArrowLeftIcon size={16} aria-hidden />{t("tags.myTags")}</Link>
        <PageHeading title={t("tags.printTagSheet")} detail={t("tags.printAtActualSizeAndCutAlong")} action={<TagPrintButton />} />
      </div>
      <div className={styles.sheet}>
        {[52, 62, 75].map((size) => (
          <div className={styles.sticker} key={size} style={{ width: size + "mm" }}>
            {/* SVG markup comes only from the QR encoder's numeric coordinates. */}
            <div aria-label={t("tags.scanToReportThisItemFound")} role="img" className={styles.qr} dangerouslySetInnerHTML={{ __html: svg }} />
            <strong>{t("tags.foundThisScanToReturnItVia")}</strong>
            <p className={styles.code}><span>{manualPrefix}</span><br />{tag.code}</p>
          </div>
        ))}
      </div>
    </section>
  )
}
