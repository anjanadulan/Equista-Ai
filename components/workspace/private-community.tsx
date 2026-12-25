"use client"

import { useFormStatus } from "react-dom"
import { HeartIcon } from "@phosphor-icons/react"
import { sendThanks } from "@/lib/community/actions"
import { thanksPresets, type ThanksPreset } from "@/lib/community/model"
import { useTranslator } from "@/lib/i18n/client"
import { Action, ChoiceCard, ChoiceGroup } from "./ui"
import styles from "./work.module.css"

/** A ready-made thank-you to the finder after a verified return. */
export function PrivateThanks({ claim, preset }: { claim: string; preset: ThanksPreset | null }) {
  const { t } = useTranslator()
  return (
    <section id="private-thanks" className={styles.card} aria-labelledby="private-thanks-title">
      <header className={styles.head}>
        <span className={`${styles.icon} eq-pastel-pink`} aria-hidden><HeartIcon size={24} weight="duotone" /></span>
        <div>
          <h2 id="private-thanks-title">{t("inbox.thankYourFinder")}</h2>
          <p>{preset ? null : t("inbox.yourReturnIsVerifiedSendOnePrivate")}</p>
        </div>
      </header>
      {preset ? (
        <p role="status">{t("inbox.sentNote", { note: t(`inbox.thanks.${preset}`) })}</p>
      ) : (
        <form action={sendThanks.bind(null, claim)} className="eq-form">
          <ChoiceGroup legend={t("inbox.chooseYourNote")} columns={1}>
            {(Object.keys(thanksPresets) as ThanksPreset[]).map((value) => (
              <ChoiceCard key={value} name="preset" value={value} tone="pink"
                title={t(`inbox.thanks.${value}`)} defaultChecked={value === "grateful"} />
            ))}
          </ChoiceGroup>
          <div className={styles.actions}><SendThanks>{t("inbox.sendPrivateThankYou")}</SendThanks></div>
        </form>
      )}
    </section>
  )
}

function SendThanks({ children }: { children: string }) {
  const { pending } = useFormStatus()
  const { t } = useTranslator()
  return <Action type="submit" disabled={pending}>{pending ? t("common.saving") : children}</Action>
}
