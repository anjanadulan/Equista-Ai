import Link from "next/link"
import {
  ArrowLeftIcon,
  DeviceMobileIcon,
  IdentificationCardIcon,
  MapPinIcon,
} from "@phosphor-icons/react/dist/ssr"
import type { MessageKey } from "@/lib/i18n/messages"
import { getTranslator } from "@/lib/i18n/server"
import type { ClaimDetail } from "@/lib/claims/model"
import { localizePhotoOnly } from "@/lib/reports/photo-first"
import { cn } from "@/lib/utils"
import { dateText } from "@/lib/workspace/dates"
import type { ClaimStatus } from "@/lib/workspace/model"
import { CloseLostReportForm, WithdrawClaimForm } from "./claim-forms"
import { answerText } from "./claims-answers"
import { claimTones } from "./claims"
import type { readClaimDecisions } from "./claims-data"
import { DeskHandoverCode, type HandoverCode } from "./desk-handover-code"
import {
  ActionLink,
  Callout,
  ItemArt,
  SectionHeader,
  Timeline,
  type TimelineEntry,
} from "./ui"
import styles from "./claims.module.css"

const heroCopy = {
  Pending: ["claiming.heroPending", "claiming.heroPendingDetail"],
  // DeskHandoverCode shows its own title.
  Approved: ["claiming.heroApproved", null],
  Rejected: ["claiming.heroRejected", "claiming.heroRejectedDetail"],
  Withdrawn: ["claiming.heroWithdrawn", "claiming.heroWithdrawnDetail"],
  "Handed over": ["claiming.heroReturned", "claiming.heroReturnedDetail"],
} as const satisfies Record<ClaimStatus, readonly [MessageKey, MessageKey | null]>

/**
 * What a claimant may see about their claim. Only named fields are read from the claim, so
 * the evidence band, verdicts, expected answers and signals can never end up on this page.
 */
export async function ClaimScreen({ claim, decisions, code, submitted = false }: {
  claim: ClaimDetail
  decisions: Awaited<ReturnType<typeof readClaimDecisions>>
  code: HandoverCode
  submitted?: boolean
}) {
  const { t, locale } = await getTranslator()
  const { status, reason, handovers, evidence, submittedAnswers, answersUnavailable, lost } = claim
  const found = localizePhotoOnly(claim.found, t)
  const pending = status === "Pending"
  const approved = status === "Approved"
  const waiting = approved && !claim.deskPlace
  const [title, detail] = heroCopy[status]
  const date = (at: string) => dateText(at, true, "Asia/Colombo", locale)
  const returned = handovers.find(({ outcome }) => outcome === "Completed")
  const answered = submittedAnswers.length > 0 || Boolean(evidence)

  const staffWrote = (text: string | null) =>
    text ? (
      <>
        {t("claiming.staffWrote")}
        <p className={styles.quote}>{text}</p>
      </>
    ) : undefined
  const decided = decisions.findLast((event) => event.status === status)?.at
  const approvedAt = decisions.find((event) => event.status === "Approved")?.at

  const entries: TimelineEntry[] = [
    { id: "sent", title: t("claiming.eventSent"), at: date(claim.at), state: "done" },
  ]
  if (pending)
    entries.push(
      { id: "checking", title: t("claiming.eventChecking"), detail: t("claiming.nextDetail"), state: "current" },
      { id: "decision", title: t("claiming.eventDecision"), state: "upcoming" },
      { id: "collect", title: t("claiming.eventCollect"), state: "upcoming" }
    )
  if (approvedAt || approved || status === "Handed over")
    entries.push({
      id: "approved",
      title: t(claim.instant ? "claiming.eventInstant" : "claiming.eventApproved"),
      at: approvedAt && date(approvedAt),
      detail: status === "Rejected" ? undefined
        : claim.instant ? t("claiming.eventInstantDetail") : staffWrote(reason),
      state: "done",
    })
  for (const attempt of handovers.toReversed())
    if (attempt.outcome === "Incomplete")
      entries.push({
        id: attempt.id,
        title: t("claiming.eventMissed"),
        at: date(attempt.at),
        detail: staffWrote(attempt.note),
        state: "stopped",
      })
  if (approved)
    entries.push(
      waiting
        ? { id: "arrives", title: t("claiming.eventArrives"), state: "current" }
        : {
            id: "arrives",
            title: t("claiming.eventAtDesk"),
            detail: t("receiving.keptIn", { place: claim.deskPlace! }),
            state: "done",
          },
      { id: "collect", title: t("claiming.eventCollect"), state: waiting ? "upcoming" : "current" }
    )
  if (status === "Rejected" || status === "Withdrawn")
    entries.push({
      id: "stopped",
      title: t(status === "Rejected" ? "claiming.eventRejected" : "claiming.eventWithdrawn"),
      at: decided && date(decided),
      detail: status === "Rejected" ? staffWrote(reason) : undefined,
      state: "stopped",
    })
  if (status === "Handed over")
    entries.push({
      id: "returned",
      title: t("claiming.eventReturned"),
      at: returned && date(returned.at),
      detail: staffWrote(returned?.note ?? null),
      state: "done",
    })

  return (
    <>
      <Link className="eq-back" href="/workspace/claims">
        <ArrowLeftIcon size={16} aria-hidden />
        {t("claims.myClaims")}
      </Link>

      {approved ? (
        <DeskHandoverCode code={code} place={claim.deskPlace} item={found.title} />
      ) : (
        <header className={cn(styles.hero, `eq-pastel-${claimTones[status]}`)} data-status={status}>
          <p className={styles.heroItem}>{found.title}</p>
          <h1>{t(title)}</h1>
          {submitted && pending && (
            <p role="status"><strong>{t("claiming.heroSent")}</strong></p>
          )}
          {detail && <p>{t(detail)}</p>}
          {(status === "Rejected" || status === "Withdrawn") && (
            <ActionLink href="/workspace/search?kind=Found">{t("claiming.findMore")}</ActionLink>
          )}
        </header>
      )}

      {status === "Handed over" && lost && !lost.hidden && (
        lost.status === "Open" ? (
          <section className={styles.panel} aria-labelledby="claim-lost">
            <SectionHeader id="claim-lost" title={t("claiming.backTitle")} detail={t("claiming.backDetail", { title: lost.title })} />
            <CloseLostReportForm id={lost.id} revision={lost.revision} />
          </section>
        ) : lost.status === "Closed" && (
          <Callout live tone="success" title={t("claiming.backClosed")} />
        )
      )}

      <div className={styles.columns}>
        <div className={styles.stack}>
          <section className={styles.panel} aria-labelledby="claim-progress">
            <SectionHeader id="claim-progress" title={t("claiming.progress")} />
            <Timeline entries={entries} label={t("claiming.progress")} />
          </section>

          <section className={styles.panel} aria-labelledby="claim-answers">
            <SectionHeader id="claim-answers" title={t("claiming.answersTitle")} detail={t("claiming.answersDetail")} />
            {(answersUnavailable || evidence === null) && (
              <p className="eq-helper">{t("claiming.answersUnavailable")}</p>
            )}
            {(answered || lost) && (
              <dl className={styles.answers}>
                {submittedAnswers.map(({ question, answer }) => (
                  <div key={question}>
                    <dt>{question}</dt>
                    <dd data-quiet={answer === null || undefined}>
                      {answer === null ? t("claiming.notSure") : answerText(t, answer)}
                    </dd>
                  </div>
                ))}
                {evidence && (
                  <div>
                    <dt>{t(submittedAnswers.length ? "claiming.statement" : "claiming.statementRequired")}</dt>
                    <dd>{evidence}</dd>
                  </div>
                )}
                {lost && (
                  <div>
                    <dt>{t("claiming.linkReport")}</dt>
                    <dd><Link href={"/workspace/reports/" + lost.id}>{lost.title}</Link></dd>
                  </div>
                )}
              </dl>
            )}
          </section>
        </div>

        <div className={styles.stack}>
          {(pending || approved) && (
            <section className={styles.panel} aria-labelledby="claim-bring">
              <SectionHeader id="claim-bring" title={t(approved ? "claiming.bringTitle" : "claiming.bringTitleLater")} />
              <ul className={styles.bring}>
                <li>
                  <DeviceMobileIcon size={24} weight="duotone" aria-hidden />
                  {t("claiming.bringPhone")}
                </li>
                <li>
                  <IdentificationCardIcon size={24} weight="duotone" aria-hidden />
                  {t("claiming.bringId")}
                </li>
              </ul>
            </section>
          )}
          <section className={cn(styles.panel, styles.item)} aria-labelledby="claim-item">
            <ItemArt listing={claim.found} photo={claim.foundPhoto} large />
            <h2 id="claim-item">{found.title}</h2>
            <p>{found.summary}</p>
            {claim.foundPhoto && <p>{t("claiming.clearPhoto")}</p>}
            <p className={styles.until}>
              <MapPinIcon size={16} aria-hidden />
              {found.zoneName} · {dateText(found.eventDate, false, "UTC", locale)}
            </p>
          </section>
          {pending && (
            <details className={styles.withdraw}>
              <summary>{t("claiming.changedMind")}</summary>
              <WithdrawClaimForm id={claim.id} />
            </details>
          )}
        </div>
      </div>
    </>
  )
}
