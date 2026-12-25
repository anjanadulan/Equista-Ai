import { randomUUID } from "node:crypto"
import Link from "next/link"
import { ArrowLeftIcon, ArrowRightIcon, CaretDownIcon } from "@phosphor-icons/react/dist/ssr"
import { notFound } from "next/navigation"
import { getHandoverTarget, readClaimProof } from "@/lib/claims/repository"
import { listDeskLocations } from "@/lib/desk/repository"
import { getTranslator } from "@/lib/i18n/server"
import { recordEvidenceView } from "@/lib/ownership/repository"
import { localizePhotoOnly } from "@/lib/reports/photo-first"
import { toCampusInput } from "@/lib/reports/validation"
import { readClaimItems, readHandoverCodeState } from "./claims-data"
import { AnswerTable } from "./claims-review"
import { HandoverForm } from "./desk-handover-form"
import { DeskReceiveForm } from "./desk-receive-form"
import { personInitials } from "./operations"
import { ActionLink, Callout, Feedback, ItemArt, PageHeading, SectionHeader, Stepper } from "./ui"
import styles from "./desk-handover.module.css"

export async function DeskHandoverScreen({
  actor, id, initialPin,
}: {
  actor: string
  id: string
  initialPin?: string
}) {
  const { t } = await getTranslator()
  const claim = await getHandoverTarget(actor, id)
  if (!claim) notFound()
  const back = "/workspace/review/" + claim.id
  if (claim.status !== "Approved" || claim.foundHidden || claim.foundStatus !== "Open")
    return (
      <Feedback tone="error" title={t("desk.handoverUnavailable")}
        detail={t("desk.handoverRequiresAnApprovedClaimAndAn")}
        href={back} linkLabel={t("desk.viewClaim")} />
    )

  const waiting = !claim.deskPlace
  // Rules approved it, so nobody has compared these answers with the item yet.
  const unchecked = claim.instant === "open"
  const [items, codeState, locations, proof] = await Promise.all([
    readClaimItems(actor, [claim.id]),
    readHandoverCodeState(actor, claim.id),
    waiting ? listDeskLocations(actor) : [],
    unchecked ? readClaimProof(actor, claim.id) : null,
    unchecked && recordEvidenceView(actor, claim.id),
  ])
  const item = items.get(claim.id)
  const name = claim.claimantName
  const handover = claim.instant === "contested" ? (
    <Callout tone="warning" title={t("handing.contestedTitle")}
      action={<ActionLink href={back}>{t("handing.contestedAction")}<ArrowRightIcon size={16} aria-hidden /></ActionLink>}>
      {t("handing.contestedDetail")}
    </Callout>
  ) : unchecked && !proof?.complete ? (
    <Callout tone="warning" title={t("reviewing.unreadableTitle")}>{t("handing.unreadableDetail")}</Callout>
  ) : (
    <HandoverForm
      id={id}
      name={name}
      attempt={randomUUID()}
      initialAt={toCampusInput(new Date())}
      initialPin={initialPin}
      codeState={codeState}
      answers={proof?.record && (
        <section className={styles.answers} aria-labelledby="handover-answers">
          <SectionHeader id="handover-answers" title={t("handing.compareTitle")} detail={t("handing.compareDetail")} />
          <AnswerTable answers={proof.record.assessment.answers} t={t} />
        </section>
      )}
    />
  )
  return (
    <>
      <Link className="eq-back" href={back}>
        <ArrowLeftIcon size={16} aria-hidden />
        {t("desk.backToClaim")}
      </Link>
      <PageHeading title={t("handing.title")} />
      <div className={styles.steps}>
        <Stepper
          steps={[t("handing.stepApproved"), t("receiving.step"), t("handing.stepPin"), t("handing.stepGive")]}
          current={waiting ? 1 : 2}
          label={t("handing.steps")}
        />
      </div>
      <div className={styles.columns}>
        {waiting ? (
          <div className={styles.waiting}>
            <DeskReceiveForm id={claim.foundId} detail={t("receiving.detail", { name })} locations={locations} />
            {/* A scanned code means that the owner is standing here. */}
            <details className={styles.more} open={Boolean(initialPin)}>
              <summary>{t("receiving.inHand", { name })}<CaretDownIcon size={16} aria-hidden /></summary>
              {handover}
            </details>
          </div>
        ) : handover}
        <aside className={styles.item} aria-label={t("handing.givingTo")}>
          {item && <ItemArt listing={item.item} photo={item.photo} large />}
          <div>
            <p>{t("handing.givingTo")}</p>
            <h2>{item ? localizePhotoOnly(item.item, t).title : claim.title}</h2>
            <p className={styles.person}>
              <span className="eq-avatar eq-pastel-lavender" aria-hidden>{personInitials(name)}</span>
              <strong>{t("handing.to", { name })}</strong>
            </p>
            {claim.deskPlace && <p>{t("receiving.keptIn", { place: claim.deskPlace })}</p>}
            {claim.tagOfAnother && <p><strong>{t("reviewing.signalOtherTag")}</strong></p>}
            <p className={styles.check}>{t("handing.checkPerson")}</p>
          </div>
        </aside>
      </div>
    </>
  )
}
