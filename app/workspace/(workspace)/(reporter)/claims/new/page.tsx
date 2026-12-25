import { randomUUID } from "node:crypto"
import Link from "next/link"
import {
  ArrowLeftIcon,
  CalendarBlankIcon,
  CaretDownIcon,
  LockSimpleIcon,
  MapPinIcon,
} from "@phosphor-icons/react/dist/ssr"
import { getTranslator, titled } from "@/lib/i18n/server"
import { readItemPhoto } from "@/components/workspace/claims-data"
import { NewClaimForm } from "@/components/workspace/claims-new-form"
import styles from "@/components/workspace/claims-new.module.css"
import {
  ActionLink,
  BlurredPhoto,
  Callout,
  Feedback,
  ItemArt,
  PageHeading,
} from "@/components/workspace/ui"
import { requireViewer } from "@/lib/auth/viewer"
import { claimHref } from "@/lib/claims/model"
import { getClaimEntry } from "@/lib/claims/repository"
import { reportMatchHref } from "@/lib/matching/model"
import { localizePhotoOnly } from "@/lib/reports/photo-first"
import { dateText } from "@/lib/workspace/dates"

export const generateMetadata = titled("claiming.title")

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{
    item?: string | string[]
    report?: string | string[]
    candidate?: string | string[]
  }>
}) {
  const { t, locale } = await getTranslator()
  const { item, report, candidate } = await searchParams
  const query = new URLSearchParams()
  if (typeof item === "string") query.set("item", item)
  if (typeof report === "string") query.set("report", report)
  if (typeof candidate === "string") query.set("candidate", candidate)
  const viewer = await requireViewer(
    "/workspace/claims/new" + (query.size ? "?" + query : ""),
    "Reporter"
  )
  const source = {
    foundId: typeof item === "string" ? item : "",
    sourceId: typeof report === "string" ? report : null,
    candidateId: typeof candidate === "string" ? candidate : null,
  }
  const malformed =
    Array.isArray(report) ||
    Array.isArray(candidate) ||
    Boolean(source.sourceId) !== Boolean(source.candidateId)
  const entry = malformed ? null : await getClaimEntry(viewer.id, source)
  if (!entry)
    return (
      <Feedback
        tone="error"
        title={t("claims.cannotClaim")}
        detail={t("claims.cannotClaimDetail")}
        href="/workspace/search?kind=Found"
        linkLabel={t("claims.exploreFoundItems")}
      />
    )

  const access = await readItemPhoto(viewer.id, entry.found.id)
  // Anything clearer than the preview would defeat the questions, so it is not shown here.
  const photo = access?.variant === "preview" ? access : null
  const found = localizePhotoOnly(entry.found, t)
  return (
    <>
      <Link
        href={source.sourceId && source.candidateId
          ? reportMatchHref(source.sourceId, source.candidateId)
          : "/workspace/search/" + source.foundId}
        className="eq-back"
      >
        <ArrowLeftIcon size={16} aria-hidden />
        {t("claiming.backToItem")}
      </Link>
      <PageHeading
        title={t("claiming.title")}
        detail={t(entry.questions.length || entry.questionsUnavailable ? "claiming.intro" : "claiming.introNoQuestions")}
      />
      <div className={styles.page}>
        <aside className={styles.item}>
          {photo ? (
            <BlurredPhoto
              src={`/api/reports/${photo.reportId}/photo?revision=${photo.revision}`}
              alt={t("claiming.blurredAlt")}
            />
          ) : (
            <ItemArt listing={found} />
          )}
          <div className={styles.itemCopy}>
            <h2>{found.title}</h2>
            <p className={styles.summaryText}>{found.summary}</p>
            <div className={styles.facts}>
              <span><MapPinIcon size={16} aria-hidden />{found.zoneName}</span>
              <span>
                <CalendarBlankIcon size={16} aria-hidden />
                <time dateTime={found.eventDate}>{dateText(found.eventDate, false, "UTC", locale)}</time>
              </span>
            </div>
          </div>
          <details className={styles.why}>
            <summary>
              <LockSimpleIcon size={17} weight="fill" aria-hidden />
              {t(photo ? "claiming.whyBlurred" : "claiming.whyNoPhoto")}
              <CaretDownIcon size={16} aria-hidden />
            </summary>
            <p>{t(photo ? "claiming.whyBlurredDetail" : "claiming.whyNoPhotoDetail")}</p>
          </details>
        </aside>
        {entry.questionsUnavailable ? (
          <Callout
            tone="warning"
            title={t("claiming.unavailableTitle")}
            action={<ActionLink variant="secondary" href={claimHref(source)}>{t("claiming.tryAgain")}</ActionLink>}
          >
            {t("claiming.unavailableDetail")}
          </Callout>
        ) : (
          <NewClaimForm
            key={source.foundId + (source.candidateId ?? "")}
            id={randomUUID()}
            source={source}
            questions={entry.questions}
            lostReports={entry.lostReports}
          />
        )}
      </div>
    </>
  )
}
