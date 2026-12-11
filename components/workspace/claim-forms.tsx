"use client"

import { displayValue } from "@/lib/i18n/labels"
import { useTranslator } from "@/lib/i18n/client"
import { useActionState, useState } from "react"
import {
  decideClaim,
  recordHandover,
  regenerateHandoverCode,
  submitClaim,
  withdrawClaim,
} from "@/app/workspace/(workspace)/claim-actions"
import { CLAIM_TEXT_LIMIT } from "@/lib/claims/model"
import type { ClaimSource } from "@/lib/claims/model"
import type { HandoverOutcome } from "@/lib/workspace/model"
import { Input, Textarea } from "@/components/ui/text-controls"
import { ChoiceField } from "@/components/ui/choice-field"
import { ConfirmForm } from "@/components/ui/confirm-action"
import { Action, Field, fieldA11y, FormActions, FormFeedback, FormHeader, Panel } from "./ui"

export function NewClaimForm({
  id,
  source,
  lostReports,
}: {
  id: string
  source: ClaimSource
  lostReports: { id: string; title: string; eventDate: string }[]
}) {
  const { t } = useTranslator()
  const [result, action, pending] = useActionState(submitClaim, {})
  const [lostId, setLostId] = useState(
    lostReports.some((report) => report.id === source.sourceId)
      ? (source.sourceId ?? "")
      : ""
  )
  const [evidence, setEvidence] = useState("")
  const errors = result.error?.fields
  return (
    <Panel className="eq-form-panel">
      <FormHeader title={t("claims.privateOwnershipEvidence")} description={t("claims.describeADetailOnlyTheOwnerWould")} />
      <form className="eq-form" action={action}>
        <input type="hidden" name="id" value={id} />
        <input type="hidden" name="foundId" value={source.foundId} />
        <input type="hidden" name="sourceId" value={source.sourceId ?? ""} />
        <input
          type="hidden"
          name="candidateId"
          value={source.candidateId ?? ""}
        />
        {lostReports.length > 0 && (
          <Field
            id="claim-report"
            label={t("claims.linkMyLostReportOptional")}
            error={errors?.lostId}
          >
            <ChoiceField
              {...fieldA11y("claim-report", errors?.lostId)}
              name="lostId"
              value={lostId}
              onValueChange={setLostId}
              options={[
                { value: "", label: t("claims.chooseAReport") },
                ...lostReports.map((report) => ({
                  value: report.id,
                  label: report.title + " · " + report.eventDate,
                })),
              ]}
            />
          </Field>
        )}
        <Field
          id="claim-evidence"
          label={t("claims.privateOwnershipEvidence")}
          hint={t("claims.describeADetailOnlyTheOwnerWould")}
          error={errors?.evidence}
        >
          <Textarea
            {...fieldA11y("claim-evidence", errors?.evidence, true)}
            name="evidence"
            rows={5}
            maxLength={CLAIM_TEXT_LIMIT}
            required
            value={evidence}
            onChange={(event) => setEvidence(event.target.value)}
          />
        </Field>
        <FormFeedback error={result.error ?? null} />
        <FormActions>
          <Action type="submit" disabled={pending}>
            {pending ? t("claims.submitting") : t("claims.submitPrivateClaim")}
          </Action>
        </FormActions>
      </form>
    </Panel>
  )
}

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

export function ClaimDecisionForm({
  id,
  approved,
  canApprove,
  foundRevision,
  lostRevision,
}: {
  id: string
  approved: boolean
  canApprove: boolean
  foundRevision: number
  lostRevision: number | null
}) {
  const { t } = useTranslator()
  const [result, action, pending] = useActionState(decideClaim, {})
  const [reason, setReason] = useState("")
  const [verified, setVerified] = useState(false)
  const error = result.error?.fields?.reason
  return (
    <Panel className="eq-form-panel">
      <FormHeader title={approved ? t("claims.revokeApproval") : t("claims.recordADecision")} description={t("claims.theClaimantCanReadThisReasonKeep")} />
      <ConfirmForm
        className="eq-form"
        action={action}
        confirmation={(submitter) => {
          const decision = submitter?.getAttribute("value")
          if (decision === "approve")
            return {
              title: t("claims.approveThisClaim"),
              description:
                t("claims.thisRecordsYourDecisionAndAllowsStaff"),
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
        <Field
          id="decision-reason"
          label={t("claims.decisionReason")}
          error={error}
          hint={t("claims.theClaimantCanReadThisReasonKeep")}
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
        {!approved && canApprove && lostRevision !== null && (
          <label className="eq-claim-verification">
            <input
              type="checkbox"
              name="verifyLost"
              checked={verified}
              onChange={(event) => setVerified(event.target.checked)}
            />
            {t("claims.verifyTheLinkedLostReportForClosure")}
          </label>
        )}
        {!approved && !canApprove && (
          <p className="eq-helper">
            {t("claims.approvalIsUnavailableCheckTheEvidenceReport")}
          </p>
        )}
        <FormFeedback
          error={result.error ?? null}
          complete={result.saved}
          message={t("claims.decisionRecorded")}
        />
        <FormActions>
          {!approved && (
            <Action
              type="submit"
              name="decision"
              value="approve"
              disabled={pending || !canApprove}
            >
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
            {approved ? t("claims.revokeAndReject") : t("claims.rejectClaim")}
          </Action>
        </FormActions>
      </ConfirmForm>
    </Panel>
  )
}

export function HandoverForm({
  id,
  attempt,
  initialAt,
  initialPin = "",
}: {
  id: string
  attempt: string
  initialAt: string
  initialPin?: string
}) {
  const translator = useTranslator()
  const { t } = translator
  const [result, action, pending] = useActionState(recordHandover, {})
  const [at, setAt] = useState(initialAt)
  const [outcome, setOutcome] = useState<HandoverOutcome>("Completed")
  const [note, setNote] = useState("")
  const [pin, setPin] = useState(initialPin)
  const errors = result.error?.fields
  return (
    <Panel className="eq-form-panel">
      <FormHeader title={t("claims.handoverOutcome")} description={t("forms.handoverDescription")} />
      <ConfirmForm
        className="eq-form eq-form-grid"
        action={action}
        confirmation={() =>
          outcome === "Completed"
            ? {
                title: t("claims.completeThisHandover"),
                description:
                  t("claims.thisRecordsThatTheItemWasReturned"),
                confirmLabel: t("claims.completeHandover"),
              }
            : null
        }
      >
        <input type="hidden" name="id" value={id} />
        <input type="hidden" name="attempt" value={attempt} />
        <Field
          id="handover-at"
          label={t("claims.dateAndTimeSriLanka")}
          error={errors?.at}
        >
          <Input
            {...fieldA11y("handover-at", errors?.at)}
            type="datetime-local"
            name="at"
            value={at}
            onChange={(event) => setAt(event.target.value)}
            required
          />
        </Field>
        <Field id="handover-outcome" label={t("claims.outcome")}>
          <ChoiceField
            id="handover-outcome"
            name="outcome"
            value={outcome}
            onValueChange={(value) => setOutcome(value as HandoverOutcome)}
            options={["Completed", "Incomplete"].map((value) => ({
              value,
              label: displayValue(translator, value),
            }))}
          />
        </Field>
        {outcome === "Completed" && (
          <Field id="handover-pin" label={t("claims.claimantSSixDigitPin")} error={errors?.pin} wide>
            <Input
              {...fieldA11y("handover-pin", errors?.pin)}
              name="pin"
              type="text"
              autoComplete="off"
              inputMode="numeric"
              pattern="[0-9]{6}"
              maxLength={6}
              required
              value={pin}
              onChange={(event) => setPin(event.target.value)}
            />
          </Field>
        )}
        <Field
          id="handover-note"
          label={
            outcome === "Incomplete" ? t("claims.reason") : t("claims.handoverNoteOptional")
          }
          hint={t("claims.theClaimantCanReadThisNote")}
          error={errors?.note}
          wide
        >
          <Textarea
            {...fieldA11y("handover-note", errors?.note, true)}
            name="note"
            rows={3}
            maxLength={CLAIM_TEXT_LIMIT}
            value={note}
            onChange={(event) => setNote(event.target.value)}
            required={outcome === "Incomplete"}
          />
        </Field>
        <div className="eq-field-wide">
          <FormFeedback error={result.error ?? null} />
        </div>
        <FormActions>
          <Action type="submit" disabled={pending}>
            {pending ? t("claims.recording") : t("claims.saveHandover")}
          </Action>
        </FormActions>
      </ConfirmForm>
    </Panel>
  )
}

export function RegenerateHandoverCodeForm({ id }: { id: string }) {
  const { t } = useTranslator()
  const [result, action, pending] = useActionState(regenerateHandoverCode, {})
  return (
    <Panel className="eq-form-panel">
      <FormHeader title={t("claims.replaceTheHandoverCode")} description={t("claims.theCurrentPinAndQrCodeExpire")} />
      <ConfirmForm className="eq-form" action={action} confirmation={{
        title: t("claims.generateANewHandoverCode"),
        description: t("claims.theCurrentPinAndQrCodeExpire"),
        confirmLabel: t("claims.generateNewCode"),
      }}>
        <input type="hidden" name="id" value={id} />
        <FormFeedback error={result.error ?? null} complete={result.saved}
          message={t("claims.newCodeGeneratedAskTheClaimantTo")} />
        <FormActions>
          <Action type="submit" disabled={pending}>{t("claims.generateNewCode")}</Action>
        </FormActions>
      </ConfirmForm>
    </Panel>
  )
}
