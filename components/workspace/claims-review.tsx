import Link from "next/link"
import type { ReactNode } from "react"
import {
  ArrowDownIcon,
  ArrowLeftIcon,
  ArrowRightIcon,
  ArrowSquareOutIcon,
  CheckCircleIcon,
  EyeIcon,
  HandshakeIcon,
  InfoIcon,
  LockSimpleIcon,
  QuestionIcon,
  ScalesIcon,
  SealCheckIcon,
  UsersThreeIcon,
  XCircleIcon,
} from "@phosphor-icons/react/dist/ssr"
import type { Icon } from "@phosphor-icons/react"
import { displayValue } from "@/lib/i18n/labels"
import type { MessageKey, Translator } from "@/lib/i18n/messages"
import { getTranslator } from "@/lib/i18n/server"
import type { ClaimDetail } from "@/lib/claims/model"
import { isProof } from "@/lib/ownership/model"
import { claimSummary, type SummaryLine } from "@/lib/ownership/summary"
import type {
  AnswerVerdict,
  AssessedAnswer,
  ClaimSignal,
  OwnershipAssessment,
  OwnershipBand,
} from "@/lib/ownership/model"
import { localizePhotoOnly } from "@/lib/reports/photo-first"
import { cn } from "@/lib/utils"
import { dateText } from "@/lib/workspace/dates"
import { ClaimDecisionForm, ConfirmApprovalForm } from "./claim-forms"
import { answerText } from "./claims-answers"
import { BandNote, claimTones } from "./claims"
import type { RivalClaim } from "./claims-data"
import { personInitials } from "./operations"
import {
  ActionLink,
  BandMeter,
  Callout,
  ItemArt,
  SectionHeader,
  Status,
  Tag,
} from "./ui"
import styles from "./claims-review.module.css"

const bandCopy = {
  strong: "reviewing.bandStrong",
  mixed: "reviewing.bandMixed",
  weak: "reviewing.bandWeak",
  none: "reviewing.bandNone",
} as const satisfies Record<OwnershipBand, MessageKey>

const verdicts = {
  prior: { label: "reviewing.verdictPrior", icon: SealCheckIcon },
  hidden: { label: "reviewing.verdictHidden", icon: CheckCircleIcon },
  public: { label: "reviewing.verdictPublic", icon: EyeIcon },
  compare: { label: "reviewing.verdictCompare", icon: ScalesIcon },
  wrong: { label: "reviewing.verdictWrong", icon: XCircleIcon },
  unsure: { label: "reviewing.verdictUnsure", icon: QuestionIcon },
} as const satisfies Record<AnswerVerdict, { label: MessageKey; icon: Icon }>

const easyToGuess = (answer: AssessedAnswer) =>
  (answer.verdict === "hidden" || answer.verdict === "prior") && !isProof(answer)

/** What a line of the summary is about, for its icon. */
const summaryIcons = {
  provedAll: CheckCircleIcon,
  provedSome: CheckCircleIcon,
  differentOne: XCircleIcon,
  different: XCircleIcon,
  compareOne: ScalesIcon,
  compare: ScalesIcon,
  weakRight: EyeIcon,
  onlyPublic: EyeIcon,
  newWords: InfoIcon,
  mayKnow: InfoIcon,
  rivals: UsersThreeIcon,
  lostFirst: InfoIcon,
  lostLater: InfoIcon,
  noLost: InfoIcon,
  notSure: QuestionIcon,
} as const satisfies Record<SummaryLine["key"], Icon>

const isOpen = (status: string) => status === "Pending" || status === "Approved"

function signalText(t: Translator["t"], signal: ClaimSignal) {
  switch (signal.kind) {
    case "recent_rejections":
      return t("reviewing.signalRejections", { count: signal.count })
    case "repeat_attempt":
      return t("reviewing.signalAttempt", { attempt: signal.attempt })
    case "lost_report_after_listing":
      return signal.hours < 48
        ? t("reviewing.signalLateHours", { count: signal.hours })
        : t("reviewing.signalLateDays", { count: Math.round(signal.hours / 24) })
    case "many_open_lost_reports":
      return t("reviewing.signalManyLost", { count: signal.count })
    case "may_know_details":
      return t("reviewing.signalMayKnow")
    case "tag_of_another":
      return t("reviewing.signalOtherTag")
    // Shown on their own: links to the other claims, and the note about missing answers.
    case "competing_claims":
    case "sent_before_questions":
      return null
  }
}

export async function ReviewScreen({ claim, rivals }: {
  claim: ClaimDetail
  rivals: RivalClaim[]
}) {
  const translator = await getTranslator()
  const { t, locale } = translator
  const { assessment, status, claimantName: name } = claim
  const open = isOpen(status)
  const reviewing = !claim.reviewConflict
  const asked = assessment && assessment.answers.length > 0 ? assessment : null
  const early = claim.signals.some(({ kind }) => kind === "sent_before_questions")
  const found = localizePhotoOnly(claim.found, t)
  const active = rivals.filter((rival) => isOpen(rival.status))
  const past = rivals.filter((rival) => !isOpen(rival.status))
  const summary = claimSummary({
    assessment,
    signals: claim.signals,
    hasStatement: Boolean(claim.evidence),
    lostFirst: claim.lost && claim.lost.first,
  })
  const signals = [
    ...claim.signals.map((signal) => signalText(t, signal)).filter((text) => text !== null),
    ...(claim.claimantOwnsTag ? [t("reviewing.signalTag")] : []),
  ]

  return (
    <div className={styles.page}>
      <Link className="eq-back" href="/workspace/review">
        <ArrowLeftIcon size={16} aria-hidden />
        {t("claims.reviewQueue")}
      </Link>
      <header className={styles.title}>
        <span className="eq-avatar eq-pastel-lavender" aria-hidden>{personInitials(name)}</span>
        <div>
          <h1>{t("reviewing.claimedBy", { name })}</h1>
          <p>{found.title} · {t("reviewing.sentAt", { date: dateText(claim.at, true, "Asia/Colombo", locale) })}</p>
        </div>
        <Tag tone={claimTones[status]}>{displayValue(translator, status)}</Tag>
      </header>

      <Outcome claim={claim} />

      {!reviewing ? (
        <Callout tone="warning" title={t("reviewing.conflictTitle")}>{t("reviewing.conflictDetail")}</Callout>
      ) : claim.answersUnavailable ? (
        <Callout tone="warning" title={t("reviewing.unreadableTitle")}>{t("reviewing.unreadableDetail")}</Callout>
      ) : asked ? (
        <Evidence assessment={asked} summary={summary} open={status === "Pending"} />
      ) : (
        <Callout title={t(early ? "reviewing.earlyClaim" : "reviewing.noQuestions")}>
          <p>{t(early ? "reviewing.earlyClaimDetail" : "reviewing.noQuestionsDetail")}</p>
          <Summary lines={summary} t={t} />
          {status === "Pending" && <p>{t("reviewing.aid")}</p>}
        </Callout>
      )}

      {active.length > 0 && (
        <section className={styles.rivals} aria-labelledby="review-rivals">
          <header>
            <UsersThreeIcon size={26} weight="duotone" aria-hidden />
            <div>
              <h2 id="review-rivals">{t("reviewing.othersTitle")}</h2>
              <p>{t("reviewing.othersDetail")}</p>
            </div>
          </header>
          <RivalList rivals={active} />
        </section>
      )}

      <div className={styles.evidence}>
        <div className={styles.columns}>
          <div className={styles.stack}>
            {reviewing && (
              <>
                {asked && (
                  <section className={cn(styles.panel, styles.first)} aria-labelledby="review-answers">
                    <SectionHeader id="review-answers" title={t("reviewing.answersTitle")} />
                    <AnswerTable answers={asked.answers} t={t} />
                  </section>
                )}
                <Statement claim={claim} t={t} />
              </>
            )}
            <section className={styles.panel} aria-labelledby="review-report">
              <SectionHeader
                id="review-report"
                title={t("reviewing.theirReport")}
                action={claim.lost && claim.lost.status === "Open" && !claim.lost.hidden ? (
                  <Link className="eq-more-link" href={"/workspace/search/" + claim.lost.id}>
                    {t("reviewing.openReport")}<ArrowRightIcon size={16} aria-hidden />
                  </Link>
                ) : undefined}
              />
              {claim.lost ? (
                <div className={styles.lost}>
                  {claim.lostPhoto && (
                    <Photo
                      listing={{ ...claim.found, title: claim.lost.title }}
                      photo={claim.lostPhoto}
                      t={t}
                    />
                  )}
                  <div>
                    <strong>{claim.lost.title}</strong>
                    {claim.lostPhoto && <p className={styles.quiet}>{t("reviewing.theirPhoto")}</p>}
                    {(claim.lost.status !== "Open" || claim.lost.hidden) && (
                      <span className="eq-tags">
                        <Status>{claim.lost.status}</Status>
                        {claim.lost.hidden && <Tag tone="orange">{t("reviewing.listingHidden")}</Tag>}
                      </span>
                    )}
                    {claim.linkedLostVerified && (
                      <p className={styles.quiet}>{t("claims.theCustodianVerifiedTheLinkedLostReport")}</p>
                    )}
                  </div>
                </div>
              ) : (
                <p className={styles.quiet}>{t("reviewing.noReport")}</p>
              )}
            </section>
            {signals.length > 0 && (
              <section className={cn(styles.panel, styles.signals)} aria-labelledby="review-signals">
                <SectionHeader id="review-signals" title={t("reviewing.goodToKnow")} detail={t("reviewing.goodToKnowDetail")} />
                <ul>
                  {signals.map((text) => (
                    <li key={text}><InfoIcon size={20} weight="fill" aria-hidden />{text}</li>
                  ))}
                </ul>
              </section>
            )}
          </div>

          <div className={styles.stack}>
            <section className={cn(styles.panel, styles.item)} aria-labelledby="review-item">
              <SectionHeader id="review-item" title={t("reviewing.foundItem")} />
              <Photo listing={claim.found} photo={claim.foundPhoto} t={t} />
              {reviewing && !claim.foundPhoto && <p className={styles.quiet}>{t("reviewing.noPhoto")}</p>}
              {reviewing && claim.foundDetails && (
                <div className={styles.notes}>
                  <h3><LockSimpleIcon size={17} weight="fill" aria-hidden />{t("reviewing.finderNotes")}</h3>
                  <p>{claim.foundDetails}</p>
                </div>
              )}
              {reviewing && (claim.foundDetails || claim.foundPhoto) && (
                <p className={styles.quiet}>
                  {t(claim.foundDetails ? "reviewing.onlyStaff" : "reviewing.onlyStaffPhoto")}
                </p>
              )}
              <div className={styles.public}>
                <h3><EyeIcon size={17} weight="fill" aria-hidden />{t("reviewing.publicListing")}</h3>
                <strong>{found.title}</strong>
                <p>{found.summary}</p>
                <p className={styles.quiet}>{found.zoneName} · {dateText(found.eventDate, false, "UTC", locale)}</p>
                {(claim.foundStatus !== "Open" || claim.foundHidden) && (
                  <span className="eq-tags">
                    <Status>{claim.foundStatus}</Status>
                    {claim.foundHidden && <Tag tone="orange">{t("reviewing.listingHidden")}</Tag>}
                  </span>
                )}
              </div>
            </section>
            {past.length > 0 && (
              <section className={cn(styles.panel, styles.past)} aria-labelledby="review-past">
                <SectionHeader id="review-past" title={t("reviewing.othersPast")} />
                <RivalList rivals={past} />
              </section>
            )}
          </div>
        </div>

        {reviewing && status === "Pending" && (
          <div className={styles.jump}>
            <span>
              {asked && <BandNote band={asked.band} />}
              <span className={styles.jumpName}>{name}</span>
            </span>
            <a className="eq-action eq-action-primary" href="#decision">
              {t("reviewing.decide")}
              <ArrowDownIcon size={16} aria-hidden />
            </a>
          </div>
        )}
      </div>

      {reviewing && open && (
        <ClaimDecisionForm
          key={status}
          id={claim.id}
          name={name}
          approved={status === "Approved"}
          canApprove={claim.canApprove}
          rivalApproved={active.some((rival) => rival.status === "Approved")}
          contested={claim.instant === "contested"}
          foundRevision={claim.foundRevision}
          lostRevision={claim.lost?.revision ?? null}
        />
      )}

      {claim.handovers.length > 0 && (
        <section className={styles.panel} aria-labelledby="review-handovers">
          <SectionHeader id="review-handovers" title={t("reviewing.handoverHistory")} />
          <ul className="eq-handover-list">
            {claim.handovers.map((attempt) => (
              <li key={attempt.id}>
                <Status>{attempt.outcome}</Status>
                <time dateTime={new Date(attempt.at).toISOString()}>
                  {dateText(attempt.at, true, "Asia/Colombo", locale)}
                </time>
                {attempt.note && <p>{attempt.note}</p>}
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  )
}

/** What already happened, and the one thing left to do for an approved claim. */
async function Outcome({ claim }: { claim: ClaimDetail }) {
  const { t } = await getTranslator()
  const { status, reason, claimantName: name, instant } = claim
  // With a conflict, the callout below says that somebody else has to go on with this claim.
  if (status === "Pending" || (status === "Approved" && claim.reviewConflict)) return null
  // It names the verdicts, so only for a reader who may see the answers.
  const facts = claim.assessment && <p>{t("reviewing.instantFacts")}</p>
  const given = instant === "confirmed" ? <p>{t("reviewing.instantConfirmed")}</p>
    : instant === "open" ? facts
      : reason && <p>{t("reviewing.reasonGiven", { reason })}</p>
  if (status === "Approved" && instant === "contested")
    return (
      <Callout tone="warning" title={t("reviewing.contestedTitle")} icon={<UsersThreeIcon size={24} weight="fill" />}>
        <p>{t("reviewing.contestedDetail")}</p>
        {facts}
        {!claim.answersUnavailable && <ConfirmApprovalForm id={claim.id} name={name} />}
      </Callout>
    )
  if (status === "Approved") {
    const ready = claim.foundStatus === "Open" && !claim.foundHidden
    const waiting = ready && !claim.deskPlace
    return (
      <Callout
        tone={waiting ? "warning" : "success"}
        title={t(instant === "open" ? "reviewing.instantTitle" : waiting ? "receiving.notHereTitle" : "reviewing.approvedTitle")}
        icon={<HandshakeIcon size={24} weight="fill" />}
        action={ready ? (
          <ActionLink href={"/workspace/review/" + claim.id + "/handover"}>
            {t(waiting ? "receiving.record" : "reviewing.handOver")}
            <ArrowRightIcon size={16} aria-hidden />
          </ActionLink>
        ) : undefined}
      >
        {instant === "open" && waiting && <p>{t("receiving.notHereTitle")}</p>}
        <p>{t(waiting ? "receiving.notHereDetail" : ready ? "reviewing.approvedDetail" : "claims.handoverRequiresAnOpenVisibleFoundReport", { name })}</p>
        {claim.deskPlace && <p>{t("receiving.keptIn", { place: claim.deskPlace })}</p>}
        {given}
      </Callout>
    )
  }
  if (status === "Handed over")
    return <Callout tone="success" title={t("reviewing.returnedTitle", { name })}>{given}</Callout>
  return (
    <Callout title={t(status === "Rejected" ? "reviewing.rejectedTitle" : "reviewing.withdrawnTitle", { name })}>
      {status === "Rejected" && given}
    </Callout>
  )
}

async function Evidence({ assessment, summary, open }: {
  assessment: OwnershipAssessment
  summary: SummaryLine[]
  open: boolean
}) {
  const { t } = await getTranslator()
  const { band, attempt } = assessment
  return (
    <section className={styles.band} data-band={band} aria-label={t(`ui.evidence${label[band]}`)}>
      <div>
        <BandMeter band={band} />
        <p className={styles.explain}>{t(bandCopy[band])}</p>
        {attempt > 1 && <p>{t("reviewing.bandAgain")}</p>}
      </div>
      <div className={styles.tally}>
        <Summary lines={summary} t={t} />
        {open && <p>{t("reviewing.aid")}</p>}
      </div>
    </section>
  )
}

function Summary({ lines, t }: { lines: SummaryLine[]; t: Translator["t"] }) {
  return (
    <ul className={styles.summary}>
      {lines.map((line) => {
        const Icon = summaryIcons[line.key]
        return (
          <li key={line.key}>
            <Icon size={18} weight="fill" aria-hidden />
            {t(`reviewing.summary.${line.key}`, "values" in line ? line.values : undefined)}
          </li>
        )
      })}
    </ul>
  )
}

const label = { strong: "Strong", mixed: "Mixed", weak: "Weak", none: "None" } as const

/** Each question with the finder's answer beside the claimant's. For staff only. */
export function AnswerTable({ answers, t }: { answers: AssessedAnswer[]; t: Translator["t"] }) {
  return (
    <table className={styles.answers}>
      <thead>
        <tr>
          <th scope="col">{t("secretQuestions.question")}</th>
          <th scope="col">{t("reviewing.expected")}</th>
          <th scope="col">{t("reviewing.answered")}</th>
          <td />
        </tr>
      </thead>
      <tbody>
        {answers.map((answer) => <Answer key={answer.id} answer={answer} t={t} />)}
      </tbody>
    </table>
  )
}

function Answer({ answer, t }: { answer: AssessedAnswer; t: Translator["t"] }) {
  const easy = easyToGuess(answer)
  const { label, icon: Icon } = verdicts[answer.verdict]
  return (
    <tr data-verdict={easy ? "public" : answer.verdict}>
      <th scope="row">{answer.question}</th>
      <td data-label={t("reviewing.expected")}>{answerText(t, answer.expected)}</td>
      <td data-label={t("reviewing.answered")} data-given>
        {answer.answer === null ? "–" : answerText(t, answer.answer)}
      </td>
      <td>
        <span className={styles.verdict}>
          <Icon size={20} weight="fill" aria-hidden />
          {t(easy ? "reviewing.verdictEasy" : label)}
        </span>
      </td>
    </tr>
  )
}

function Statement({ claim, t }: { claim: ClaimDetail; t: Translator["t"] }) {
  const { evidence, assessment } = claim
  const words = assessment?.statement
  return (
    <section className={styles.panel} aria-labelledby="review-statement">
      <SectionHeader id="review-statement" title={t("reviewing.statementTitle")} />
      {evidence === null ? (
        <p className={styles.quiet}>{t("claims.evidenceIsCurrentlyUnavailable")}</p>
      ) : evidence === "" ? (
        <p className={styles.quiet}>{t("reviewing.statementNone")}</p>
      ) : (
        <>
          <blockquote className={styles.statement}>{evidence}</blockquote>
          {words && (
            <div className={styles.words}>
              <Words tone="new" title={t("reviewing.newWords")} detail={t("reviewing.newWordsDetail")} words={words.newTerms} none={t("reviewing.none")} />
              <Words tone="public" title={t("reviewing.publicWords")} detail={t("reviewing.publicWordsDetail")} words={words.publicTerms} none={t("reviewing.none")} />
            </div>
          )}
        </>
      )}
    </section>
  )
}

function Words({ tone, title, detail, words, none }: {
  tone: "new" | "public"
  title: string
  detail: string
  words: string[]
  none: string
}) {
  return (
    <div data-tone={tone}>
      <h3>{title}</h3>
      <p>{detail}</p>
      {words.length > 0 ? <ul>{words.map((word) => <li key={word}>{word}</li>)}</ul> : <p>{none}</p>}
    </div>
  )
}

function Photo({ listing, photo, t }: {
  listing: ClaimDetail["found"]
  photo: ClaimDetail["foundPhoto"]
  t: Translator["t"]
}): ReactNode {
  const art = <ItemArt listing={listing} photo={photo} large />
  if (!photo) return <div className={styles.photo}>{art}</div>
  return (
    <a
      className={styles.photo}
      href={`/api/reports/${photo.reportId}/photo?revision=${photo.revision}`}
      target="_blank"
      rel="noreferrer"
      aria-label={t("reviewing.openPhoto")}
    >
      {art}
      <span aria-hidden><ArrowSquareOutIcon size={18} weight="bold" /></span>
    </a>
  )
}

async function RivalList({ rivals }: { rivals: RivalClaim[] }) {
  const translator = await getTranslator()
  const { locale } = translator
  return (
    <ul className={styles.rivalList}>
      {rivals.map((rival) => (
        <li key={rival.id}>
          <Link href={"/workspace/review/" + rival.id} prefetch={false}>
            <span className="eq-avatar eq-pastel-lavender" aria-hidden>{personInitials(rival.claimantName)}</span>
            <span className={styles.rivalCopy}>
              <strong>{rival.claimantName}</strong>
              <small>{dateText(rival.at, false, "Asia/Colombo", locale)}</small>
              <span>
                <Tag tone={claimTones[rival.status]}>{displayValue(translator, rival.status)}</Tag>
                {rival.band && <BandNote band={rival.band} />}
              </span>
            </span>
            <ArrowRightIcon size={18} aria-hidden />
          </Link>
        </li>
      ))}
    </ul>
  )
}
