import Link from "next/link"
import { notFound } from "next/navigation"
import {
  ArrowLeftIcon,
  ArrowsLeftRightIcon,
  CaretDownIcon,
  CheckCircleIcon,
  ClockCountdownIcon,
  HandshakeIcon,
  PackageIcon,
  PlusIcon,
  SealQuestionIcon,
  UserFocusIcon,
} from "@phosphor-icons/react/dist/ssr"
import { DeskDisposalForm, DeskMoveForm } from "@/components/workspace/desk-forms"
import { HiddenDetailsEditor } from "@/components/workspace/hidden-details"
import {
  ActionLink, Callout, ItemArt, PageHeading, Tag, Timeline, type PastelTone, type TimelineEntry,
} from "@/components/workspace/ui"
import styles from "@/components/workspace/work.module.css"
import { requireViewer } from "@/lib/auth/viewer"
import { deskDateTime } from "@/lib/desk/dates"
import { getDeskItem, listDeskLocations } from "@/lib/desk/repository"
import { displayValue } from "@/lib/i18n/labels"
import type { MessageKey } from "@/lib/i18n/messages"
import { getTranslator, titled } from "@/lib/i18n/server"
import { ideasFor } from "@/lib/ownership/ideas"
import { getHiddenDetails } from "@/lib/ownership/repository"
import { localizePhotoOnly } from "@/lib/reports/photo-first"
import { isReportId } from "@/lib/reports/validation"

const eventTitles = {
  received: "desk.eventReceived",
  moved: "desk.eventMoved",
  released: "desk.eventReleased",
  disposed: "desk.eventDisposed",
  donated: "desk.eventDonated",
} as const satisfies Record<string, MessageKey>

export const generateMetadata = titled("nav.desk")

export default async function Page({ params, searchParams }: {
  params: Promise<{ id: string }>
  searchParams: Promise<{ added?: string | string[]; questions?: string | string[] }>
}) {
  const translator = await getTranslator()
  const { t, locale } = translator
  const { id } = await params
  const { added, questions } = await searchParams
  const path = "/workspace/desk/items/" + encodeURIComponent(id)
  const viewer = await requireViewer(path, "Custodian")
  if (!isReportId(id)) notFound()
  const [record, locations] = await Promise.all([
    getDeskItem(viewer.id, id), listDeskLocations(viewer.id),
  ])
  if (!record) notFound()
  const { history } = record
  const item = localizePhotoOnly({ ...record.item, categoryName: record.item.category, zoneName: record.item.zone }, t)
  const mine = item.ownerId === viewer.id
  const open = item.held && item.reportStatus === "Open"

  // Opening answers someone else wrote is recorded, so it happens only when asked for.
  const readQuestions = open && (mine || item.questionCount === 0 || questions === "show")
  const secret = readQuestions ? await getHiddenDetails(viewer.id, id) : null
  const destinations = locations.filter((location) => location.active && location.id !== item.locationId)

  const next: { tone: PastelTone; icon: typeof HandshakeIcon; title: string; detail: string; href?: string; label?: string } =
    !item.held
      ? { tone: "lavender", icon: PackageIcon, title: t("desk.nextLeft"), detail: t("desk.nextLeftDetail") }
      : item.claimStatus && !item.claimId
        ? { tone: "lavender", icon: UserFocusIcon, title: t("desk.nextOther"), detail: t("desk.nextOtherDetail") }
        : item.claimStatus === "Approved"
          ? { tone: "mint", icon: HandshakeIcon, title: t("dash.readyForHandover"), detail: t("desk.nextHandoverDetail"), href: `/workspace/review/${item.claimId}/handover`, label: t("desk.nextHandoverAction") }
          : item.claimStatus === "Pending"
            ? { tone: "pink", icon: UserFocusIcon, title: t("desk.nextClaim"), detail: t("desk.nextClaimDetail"), href: `/workspace/review/${item.claimId}`, label: t("desk.nextClaimAction") }
            : item.due
              ? mine
                ? { tone: "orange", icon: ClockCountdownIcon, title: t("dash.heldTooLong"), detail: t("desk.anotherCustodianMustRecordThisItemS") }
                : { tone: "orange", icon: ClockCountdownIcon, title: t("dash.heldTooLong"), detail: t("desk.nextDueDetail", { count: item.days }), href: "#outcome", label: t("desk.nextDueAction") }
              : open && item.questionCount === 0
                ? { tone: "lavender", icon: SealQuestionIcon, title: t("desk.nextQuestions"), detail: t("desk.nextQuestionsDetail"), href: "#secret", label: t("desk.nextQuestionsAction") }
                : { tone: "lavender", icon: PackageIcon, title: t("desk.nextWait"), detail: t("desk.nextWaitDetail") }
  const NextIcon = next.icon

  const story: TimelineEntry[] = history.map((entry) => ({
    id: entry.id,
    title: entry.event === "moved" ? t("desk.eventMoved", { place: entry.location }) : t(eventTitles[entry.event]),
    at: deskDateTime(entry.at, locale) + " · " + entry.actor,
    detail: entry.event === "received" ? entry.location : entry.note,
    state: "done",
  }))
  if (item.held)
    story.push(
      {
        id: "now",
        title: item.claimStatus === "Approved" ? t("dash.readyForHandover")
          : item.claimStatus === "Pending" ? t("desk.nowClaim")
            : item.due ? t("dash.heldTooLong") : t("desk.nowWaiting"),
        detail: item.days < 1 ? t("desk.arrivedToday") : t("desk.hereFor", { count: item.days }),
        state: "current",
      },
      { id: "end", title: t("desk.eventReleased"), state: "upcoming" }
    )

  return (
    <div className={styles.page}>
      <Link className="eq-back" href="/workspace/desk"><ArrowLeftIcon size={16} aria-hidden />{t("desk.backToDesk")}</Link>
      <PageHeading title={item.title} detail={item.categoryName + " · " + item.zoneName}
        action={<Tag tone={item.held ? "mint" : "lavender"}>{item.held ? item.locationName : t("desk.viewLeft")}</Tag>} />

      {added === "1" && (
        <Callout live tone="success" title={t("desk.added", { place: item.locationName })}
          action={<ActionLink variant="secondary" href={"/workspace/desk/new?place=" + item.locationId}><PlusIcon size={18} weight="bold" aria-hidden />{t("desk.addAnother")}</ActionLink>}>
          {t("desk.addedDetail")}
        </Callout>
      )}

      <section className={`${styles.next} eq-pastel-${next.tone}`} aria-labelledby="desk-next">
        <span className={styles.icon} aria-hidden><NextIcon size={30} weight="duotone" /></span>
        <div>
          <small>{t("desk.nextLabel")}</small>
          <h2 id="desk-next">{next.title}</h2>
          <p>{next.detail}</p>
        </div>
        {next.href && (
          <div className={styles.actions}><ActionLink href={next.href}>{next.label}</ActionLink></div>
        )}
      </section>

      <div className={styles.split}>
        <div className={styles.sections}>
          {open && (
            <div id="secret" tabIndex={-1} className={styles.page}>
              {secret ? (
                <>
                  <HiddenDetailsEditor reportId={id} view={secret} ideas={ideasFor(record.item.title, record.item.category)} />
                  {secret.editable && secret.details.length === 0 && <QuestionAdvice t={t} />}
                </>
              ) : item.questionCount > 0 && (
                <section className={styles.card} aria-labelledby="secret-title">
                  <header className={styles.head}>
                    <div>
                      <h2 id="secret-title">{t("secretQuestions.title")}</h2>
                      <p>{t("secretQuestions.savedCount", { count: item.questionCount })}</p>
                    </div>
                    <ActionLink variant="secondary" href={path + "?questions=show#secret"}>{t("desk.openQuestions")}</ActionLink>
                  </header>
                  <p className={styles.note}>{t("desk.openQuestionsDetail")}</p>
                </section>
              )}
            </div>
          )}
          <section className={styles.card} aria-labelledby="desk-story">
            <h2 id="desk-story">{t("desk.story")}</h2>
            <Timeline label={t("desk.story")} entries={story} />
          </section>
        </div>

        <div className={styles.sections}>
          <section className={`${styles.card} ${styles.photo}`} aria-labelledby="desk-facts">
            <ItemArt
              listing={{ id, kind: "Found", title: item.title, summary: item.summary, categoryId: "", categoryName: item.categoryName, zoneId: "", zoneName: item.zoneName, eventDate: "" }}
              photo={item.photoRevision === null ? null : { reportId: id, revision: item.photoRevision }} />
            <h2 id="desk-facts">{t("desk.itemDetails")}</h2>
            <p className={styles.note}>{item.summary}</p>
            <dl className={styles.facts}>
              <div><dt>{t("desk.storageLocation")}</dt><dd>{item.locationName}</dd></div>
              <div><dt>{t("desk.received")}</dt><dd>{deskDateTime(item.receivedAt, locale)}</dd></div>
              {item.handedInBy && <div><dt>{t("desk.handedInBy")}</dt><dd>{item.handedInBy}</dd></div>}
              {item.details && <div><dt>{t("desk.staffNote")}</dt><dd>{item.details}</dd></div>}
              <div><dt>{t("desk.reportStatus")}</dt><dd>{displayValue(translator, item.reportStatus)}</dd></div>
            </dl>
          </section>
          {item.held && destinations.length > 0 && (
            <details className={styles.fold}>
              <summary>
                <span className={`${styles.icon} eq-pastel-mint`} aria-hidden><ArrowsLeftRightIcon size={22} weight="duotone" /></span>
                <span><strong>{t("desk.moveItem")}</strong><small>{t("desk.moveDetail")}</small></span>
                <CaretDownIcon className={styles.caret} size={18} aria-hidden />
              </summary>
              <div className={styles.foldBody}><DeskMoveForm id={id} locations={destinations} /></div>
            </details>
          )}
          {item.due && !mine && (
            <section id="outcome" tabIndex={-1} className={styles.card} aria-labelledby="desk-outcome">
              <h2 id="desk-outcome">{t("desk.outcomeTitle")}</h2>
              <p className={styles.note}>{t("desk.outcomeDetail")}</p>
              <DeskDisposalForm id={id} />
            </section>
          )}
        </div>
      </div>
    </div>
  )
}

function QuestionAdvice({ t }: { t: Awaited<ReturnType<typeof getTranslator>>["t"] }) {
  return (
    <section className={styles.card} aria-labelledby="desk-advice">
      <h2 id="desk-advice">{t("desk.adviceTitle")}</h2>
      <ul className={styles.rules}>
        {(["desk.advice1", "desk.advice2", "desk.advice3"] as const).map((key) => (
          <li key={key}><CheckCircleIcon size={22} weight="fill" aria-hidden />{t(key)}</li>
        ))}
      </ul>
    </section>
  )
}
