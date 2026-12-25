"use client"

import { useTranslator } from "@/lib/i18n/client"
import type { MessageKey } from "@/lib/i18n/messages"
import { useActionState, useState } from "react"
import { CheckIcon, XIcon } from "@phosphor-icons/react"
import { closeReturnedReport, confirmApproval, decideClaim, withdrawClaim } from "@/app/workspace/(workspace)/claim-actions"
import { CLAIM_TEXT_LIMIT } from "@/lib/claims/model"
import { Textarea } from "@/components/ui/text-controls"
import { ConfirmForm } from "@/components/ui/confirm-action"
import {
  Action,
  Callout,
  ChoiceCard,
  ChoiceGroup,
  Field,
  fieldA11y,
  FormActions,
  FormFeedback,
  SectionHeader,
} from "./ui"
import styles from "./claims-review.module.css"

export function WithdrawClaimForm({ id }: { id: string }) {
  const { t } = useTranslator()
  const [result, action, pending] = useActionState(withdrawClaim, {})
  return (
    <ConfirmForm
      className="eq-form"
      action={action}
      confirmation={{
        title: t("claims.withdrawThisClaim"),
        description: t("claims.custodiansWillNoLongerReviewThisOwnership"),
        confirmLabel: t("claims.withdrawClaim"),
        destructive: true,
      }}
    >
      <input type="hidden" name="id" value={id} />
      <FormFeedback error={result.error ?? null} complete={result.saved} />
      <FormActions>
        <Action type="submit" variant="danger" disabled={pending}>
          {pending ? t("claims.withdrawing") : t("claims.withdrawClaim")}
        </Action>
      </FormActions>
    </ConfirmForm>
  )
}

/** One press closes the lost report. The item is back, so nothing is left to ask. */
export function CloseLostReportForm({ id, revision }: { id: string; revision: number }) {
  const { t } = useTranslator()
  const [result, action, pending] = useActionState(closeReturnedReport, {})
  return (
    <form className="eq-form" action={action}>
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="revision" value={revision} />
      <FormFeedback error={result.error ?? null} />
      <Action type="submit" disabled={pending}>
        <CheckIcon size={20} weight="bold" aria-hidden />
        {pending ? t("common.saving") : t("claiming.backClose")}
      </Action>
    </form>
  )
}

/** Turns an automatic approval into a normal one, after a custodian compared the claims. */
export function ConfirmApprovalForm({ id, name }: { id: string; name: string }) {
  const { t } = useTranslator()
  const [result, action, pending] = useActionState(confirmApproval, {})
  return (
    <ConfirmForm
      className="eq-form"
      action={action}
      confirmation={{
        title: t("reviewing.confirmQuestion", { name }),
        description: t("reviewing.confirmDetail"),
        confirmLabel: t("reviewing.confirmApproval"),
      }}
    >
      <input type="hidden" name="id" value={id} />
      <FormFeedback error={result.error ?? null} />
      <Action type="submit" disabled={pending}>
        <CheckIcon size={20} weight="bold" aria-hidden />
        {pending ? t("common.saving") : t("reviewing.confirmApproval")}
      </Action>
    </ConfirmForm>
  )
}

/** Ready-made reasons that say nothing about which answer was right. */
const phrases = {
  approve: ["reviewing.phraseMatch", "reviewing.phraseProof"],
  reject: ["reviewing.phraseNoMatch", "reviewing.phraseNeedMore", "reviewing.phraseOther"],
  revoke: ["reviewing.phraseMistake", "reviewing.phraseNewFacts"],
} as const satisfies Record<string, readonly MessageKey[]>

/** Puts a phrase in the text field. It replaces another phrase and never what was typed. */
export function QuickPhrases({ label, phrases, value, known, onPick }: {
  label: string
  phrases: readonly string[]
  value: string
  /** Every phrase that may be replaced without asking. */
  known: readonly string[]
  onPick: (value: string) => void
}) {
  return (
    <div className={styles.quick} role="group" aria-label={label}>
      <p aria-hidden>{label}</p>
      <div className={styles.phrases}>
        {phrases.map((phrase) => (
          <button
            key={phrase}
            type="button"
            aria-pressed={value === phrase}
            onClick={() => {
              const typed = value.trim()
              onPick(!typed || known.includes(typed) ? phrase : typed.includes(phrase) ? value : typed + "\n" + phrase)
            }}
          >
            {phrase}
          </button>
        ))}
      </div>
    </div>
  )
}

export function ClaimDecisionForm({
  id,
  name,
  approved,
  canApprove,
  rivalApproved,
  contested,
  foundRevision,
  lostRevision,
}: {
  id: string
  name: string
  approved: boolean
  canApprove: boolean
  /** Another claim on this item is approved. */
  rivalApproved: boolean
  /** This approval waits for a decision, so the way to take it back is open. */
  contested: boolean
  foundRevision: number
  lostRevision: number | null
}) {
  const { t } = useTranslator()
  const [result, action, pending] = useActionState(decideClaim, {})
  const [reason, setReason] = useState("")
  const [sameItem, setSameItem] = useState("")
  const error = result.error?.fields?.reason
  const askSameItem = !approved && canApprove && lostRevision !== null
  const say = (keys: readonly MessageKey[]) => keys.map((key) => t(key))
  const known = say([...phrases.approve, ...phrases.reject, ...phrases.revoke])
  const quick = (label: MessageKey, keys: readonly MessageKey[]) => (
    <QuickPhrases label={t(label)} phrases={say(keys)} known={known} value={reason} onPick={setReason} />
  )

  const form = (
    <ConfirmForm
      action={action}
      noValidate
      confirmation={(submitter) => {
        const decision = submitter?.getAttribute("value")
        // Nothing to confirm yet. The server answers with an error under each empty field.
        if (!reason.trim() || (decision === "approve" && askSameItem && !sameItem)) return null
        if (decision === "approve")
          return {
            title: t("claims.approveThisClaim"),
            description: t("claims.thisRecordsYourDecisionAndAllowsStaff"),
            confirmLabel: t("claims.approveClaim"),
          }
        return {
          title: approved ? t("claims.revokeThisApproval") : t("claims.rejectThisClaim"),
          description: approved
            ? t("claims.theApprovalWillBeWithdrawnAndThe")
            : t("claims.theClaimantWillSeeYourDecisionAnd"),
          confirmLabel: approved ? t("claims.revokeAndReject") : t("claims.rejectClaim"),
          destructive: true,
        }
      }}
    >
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="foundRevision" value={foundRevision} />
      <input type="hidden" name="lostRevision" value={lostRevision ?? ""} />
      {askSameItem && (
        <ChoiceGroup legend={t("reviewing.sameItem")} error={result.error?.fields?.sameItem}>
          {([
            ["yes", "reviewing.sameYes", "reviewing.sameYesDetail"],
            ["no", "reviewing.sameNo", "reviewing.sameNoDetail"],
          ] as const).map(([value, title, detail]) => (
            <ChoiceCard key={value} name="sameItem" value={value} title={t(title)} detail={t(detail)}
              defaultChecked={sameItem === value} onChange={() => setSameItem(value)} />
          ))}
        </ChoiceGroup>
      )}
      <div className={styles.compose}>
        <div className={styles.reasons}>
          {approved ? (
            quick("reviewing.quickRevoke", phrases.revoke)
          ) : (
            <>
              {canApprove && quick("reviewing.quickApprove", phrases.approve)}
              {quick("reviewing.quickReject", phrases.reject)}
            </>
          )}
        </div>
        <div className={styles.write}>
          <Field
            id="decision-reason"
            label={t("reviewing.reason")}
            error={error}
            hint={t("reviewing.reasonHint", { name })}
          >
            <Textarea
              {...fieldA11y("decision-reason", error, true)}
              rows={3}
              name="reason"
              required
              maxLength={CLAIM_TEXT_LIMIT}
              value={reason}
              onChange={(event) => setReason(event.target.value)}
            />
          </Field>
          {!approved && !canApprove && (
            <Callout tone="warning" title={t("reviewing.cannotApprove")}>
              {t(rivalApproved ? "reviewing.cannotApproveRival" : "reviewing.cannotApproveDetail")}
            </Callout>
          )}
          <FormFeedback
            error={result.error ?? null}
            complete={result.saved}
            message={t("claims.decisionRecorded")}
          />
          <div className={styles.buttons}>
            {!approved && (
              <Action type="submit" name="decision" value="approve" disabled={pending || !canApprove}>
                <CheckIcon size={20} weight="bold" aria-hidden />
                {t("claims.approveClaim")}
              </Action>
            )}
            <Action
              type="submit"
              name="decision"
              value={approved ? "revoke" : "reject"}
              variant="danger"
              disabled={pending}
            >
              <XIcon size={20} weight="bold" aria-hidden />
              {approved ? t("claims.revokeAndReject") : t("claims.rejectClaim")}
            </Action>
          </div>
        </div>
      </div>
    </ConfirmForm>
  )

  if (approved)
    return (
      <details className={styles.revoke} open={contested}>
        <summary>{t("reviewing.takeBack")}</summary>
        <div className={styles.decisionBody}>{form}</div>
      </details>
    )
  return (
    <section id="decision" className={styles.decision} aria-labelledby="decision-title">
      <SectionHeader id="decision-title" title={t("reviewing.decisionTitle")} detail={t("reviewing.decisionDetail")} />
      {form}
    </section>
  )
}
