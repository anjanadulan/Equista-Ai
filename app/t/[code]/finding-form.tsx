"use client"

import { CheckCircleIcon, HandshakeIcon, PaperPlaneTiltIcon, ShieldCheckIcon } from "@phosphor-icons/react"
import { useActionState, useState } from "react"

import type { CampusZone } from "@/components/workspace/campus-map-data"
import { PlaceFields, TimeFields } from "@/components/workspace/report-form-fields"
import type { ReportFields } from "@/components/workspace/report-form-model"
import form from "@/components/workspace/report-form.module.css"
import {
  Action,
  ActionLink,
  ChoiceCard,
  ChoiceGroup,
  Field,
  fieldA11y,
  FormFeedback,
  Timeline,
} from "@/components/workspace/ui"
import { Textarea } from "@/components/ui/text-controls"
import { useTranslator } from "@/lib/i18n/client"
import type { TagActionState } from "@/lib/tags/repository"
import styles from "./scan.module.css"

type TagAction = (state: TagActionState, data: FormData) => Promise<TagActionState>
type Custody = "desk" | "finder"

/** Where, when and who keeps it. What was typed stays when the server refuses it. */
export function FindingForm({ action, zones, now }: { action: TagAction; zones: CampusZone[]; now: string }) {
  const { t } = useTranslator()
  const [state, submit, pending] = useActionState(action, {})
  const [custody, setCustody] = useState<Custody | null>(null)
  const [message, setMessage] = useState("")
  const [fields, setFields] = useState<ReportFields>({
    title: "", categoryId: "", zoneId: "", eventAt: now, summary: "", details: "",
  })
  const shared = {
    kind: "Found" as const,
    fields,
    errors: {},
    disabled: pending,
    onChange: (values: Partial<ReportFields>) => setFields((current) => ({ ...current, ...values })),
  }

  if (state.saved)
    return (
      <div className={form.form}>
        <div className={styles.sent} role="status">
          <CheckCircleIcon size={44} weight="fill" aria-hidden />
          <h2>{t("tags.thankYouThisTaggedItemHasBeen")}</h2>
        </div>
        <Timeline
          label={t("reportForm.nextTitle")}
          entries={[
            { id: "told", title: t("tags.nextTold"), state: "done" },
            {
              id: "keep",
              title: t(custody === "finder" ? "tags.nextKeep" : "tags.nextDesk"),
              state: "current",
            },
            { id: "claim", title: t("reportForm.nextClaim"), detail: t("reportForm.nextClaimDetail"), state: "upcoming" },
          ]}
        />
        {state.reportId && (
          <div className={form.footer}>
            <ActionLink href={"/workspace/reports/" + state.reportId}>{t("tags.viewYourReport")}</ActionLink>
          </div>
        )}
      </div>
    )

  return (
    <form action={submit} className={form.form}>
      <PlaceFields {...shared} zones={zones} />
      <TimeFields {...shared} now={now} />
      <input type="hidden" name="eventAt" value={fields.eventAt} />
      <ChoiceGroup legend={t("tags.whoWillKeepTheItem")}>
        <ChoiceCard
          name="custody"
          value="desk"
          required
          checked={custody === "desk"}
          onChange={() => setCustody("desk")}
          tone="mint"
          icon={<ShieldCheckIcon size={26} weight="duotone" />}
          title={t("tags.iMLeavingItWithTheSecurity")}
          detail={t("tags.deskDetail")}
        />
        <ChoiceCard
          name="custody"
          value="finder"
          required
          checked={custody === "finder"}
          onChange={() => setCustody("finder")}
          tone="orange"
          icon={<HandshakeIcon size={26} weight="duotone" />}
          title={t("tags.iMKeepingItUntilClaimed")}
          detail={t("tags.keepDetail")}
        />
      </ChoiceGroup>
      <Field id="tag-find-message" label={t("tags.messageOptional")} hint={t("tags.leaveOutPhoneNumbersAndEmailAddresses")} optional>
        <Textarea
          {...fieldA11y("tag-find-message", undefined, true)}
          name="message"
          value={message}
          onChange={(event) => setMessage(event.currentTarget.value)}
          maxLength={1000}
          rows={3}
        />
      </Field>
      <FormFeedback error={state.error ? { message: state.error } : null} />
      <div className={form.footer}>
        <Action type="submit" disabled={pending || zones.length === 0}>
          {pending ? t("tags.submitting") : t("tags.reportFound")}
          <PaperPlaneTiltIcon size={18} weight="fill" aria-hidden />
        </Action>
      </div>
    </form>
  )
}
