"use client"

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
import { Action, Field, fieldA11y, FormFeedback, Panel } from "./ui"

export function NewClaimForm({
  id,
  source,
  lostReports,
}: {
  id: string
  source: ClaimSource
  lostReports: { id: string; title: string; eventDate: string }[]
}) {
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
            label="Link my lost report (optional)"
            error={errors?.lostId}
          >
            <ChoiceField
              {...fieldA11y("claim-report", errors?.lostId)}
              name="lostId"
              value={lostId}
              onValueChange={setLostId}
              options={[
                { value: "", label: "Choose a report" },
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
          label="Private ownership evidence"
          hint="Describe a detail only the owner would know. You and custodians can read this evidence."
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
        <Action type="submit" disabled={pending}>
          {pending ? "Submitting…" : "Submit private claim"}
        </Action>
      </form>
    </Panel>
  )
}

export function WithdrawClaimForm({ id }: { id: string }) {
  const [result, action, pending] = useActionState(withdrawClaim, {})
  return (
    <ConfirmForm
      className="eq-form"
      action={action}
      confirmation={{
        title: "Withdraw this claim?",
        description: "Custodians will no longer review this ownership claim.",
        confirmLabel: "Withdraw claim",
        destructive: true,
      }}
    >
      <input type="hidden" name="id" value={id} />
      <FormFeedback error={result.error ?? null} complete={result.saved} />
      <Action type="submit" variant="danger" disabled={pending}>
        {pending ? "Withdrawing…" : "Withdraw claim"}
      </Action>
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
  const [result, action, pending] = useActionState(decideClaim, {})
  const [reason, setReason] = useState("")
  const [verified, setVerified] = useState(false)
  const error = result.error?.fields?.reason
  return (
    <Panel className="eq-form-panel">
      <h2>{approved ? "Revoke approval" : "Record a decision"}</h2>
      <ConfirmForm
        className="eq-form"
        action={action}
        confirmation={(submitter) => {
          const decision = submitter?.getAttribute("value")
          if (decision === "approve")
            return {
              title: "Approve this claim?",
              description:
                "This records your decision and allows staff to arrange a verified handover.",
              confirmLabel: "Approve claim",
            }
          return {
            title: approved ? "Revoke this approval?" : "Reject this claim?",
            description: approved
              ? "The approval will be withdrawn and the claimant will see your rejection reason."
              : "The claimant will see your decision and reason. No handover will be authorized.",
            confirmLabel: approved ? "Revoke and reject" : "Reject claim",
            destructive: true,
          }
        }}
      >
        <input type="hidden" name="id" value={id} />
        <input type="hidden" name="foundRevision" value={foundRevision} />
        <input type="hidden" name="lostRevision" value={lostRevision ?? ""} />
        <Field
          id="decision-reason"
          label="Decision reason"
          error={error}
          hint="The claimant can read this reason. Keep private identifying details out of it."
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
            Verify the linked lost report for closure at handover
          </label>
        )}
        {!approved && !canApprove && (
          <p className="eq-helper">
            Approval is unavailable. Check the evidence, report visibility, and
            competing claims.
          </p>
        )}
        <FormFeedback
          error={result.error ?? null}
          complete={result.saved}
          message="Decision recorded."
        />
        <div className="eq-form-actions">
          {!approved && (
            <Action
              type="submit"
              name="decision"
              value="approve"
              disabled={pending || !canApprove}
            >
              Approve claim
            </Action>
          )}
          <Action
            type="submit"
            name="decision"
            value={approved ? "revoke" : "reject"}
            variant="danger"
            disabled={pending}
          >
            {approved ? "Revoke and reject" : "Reject claim"}
          </Action>
        </div>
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
  const [result, action, pending] = useActionState(recordHandover, {})
  const [at, setAt] = useState(initialAt)
  const [outcome, setOutcome] = useState<HandoverOutcome>("Completed")
  const [note, setNote] = useState("")
  const [pin, setPin] = useState(initialPin)
  const errors = result.error?.fields
  return (
    <Panel className="eq-form-panel">
      <h2>Handover outcome</h2>
      <ConfirmForm
        className="eq-form eq-form-grid"
        action={action}
        confirmation={() =>
          outcome === "Completed"
            ? {
                title: "Complete this handover?",
                description:
                  "This records that the item was returned and closes the found report. Confirm only after the physical handover.",
                confirmLabel: "Complete handover",
              }
            : null
        }
      >
        <input type="hidden" name="id" value={id} />
        <input type="hidden" name="attempt" value={attempt} />
        <Field
          id="handover-at"
          label="Date and time (Sri Lanka)"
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
        <Field id="handover-outcome" label="Outcome">
          <ChoiceField
            id="handover-outcome"
            name="outcome"
            value={outcome}
            onValueChange={(value) => setOutcome(value as HandoverOutcome)}
            options={["Completed", "Incomplete"].map((value) => ({
              value,
              label: value,
            }))}
          />
        </Field>
        {outcome === "Completed" && (
          <Field id="handover-pin" label="Claimant’s six-digit PIN" error={errors?.pin} wide>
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
            outcome === "Incomplete" ? "Reason" : "Handover note (optional)"
          }
          hint="The claimant can read this note."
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
        <div className="eq-form-actions eq-field-wide">
          <Action type="submit" disabled={pending}>
            {pending ? "Recording…" : "Save handover"}
          </Action>
        </div>
      </ConfirmForm>
    </Panel>
  )
}

export function RegenerateHandoverCodeForm({ id }: { id: string }) {
  const [result, action, pending] = useActionState(regenerateHandoverCode, {})
  return (
    <Panel className="eq-form-panel">
      <h2>Replace the handover code</h2>
      <ConfirmForm className="eq-form" action={action} confirmation={{
        title: "Generate a new handover code?",
        description: "The current PIN and QR code expire immediately. The claimant can reload their claim to see the new code.",
        confirmLabel: "Generate new code",
      }}>
        <input type="hidden" name="id" value={id} />
        <FormFeedback error={result.error ?? null} complete={result.saved}
          message="New code generated. Ask the claimant to reload their claim." />
        <Action type="submit" variant="secondary" disabled={pending}>Generate new code</Action>
      </ConfirmForm>
    </Panel>
  )
}
