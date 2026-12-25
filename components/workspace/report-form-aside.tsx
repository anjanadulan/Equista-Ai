"use client"

import {
  EyeIcon,
  EyeSlashIcon,
  ImageIcon,
  LightbulbIcon,
  LockSimpleIcon,
} from "@phosphor-icons/react"

import { useTranslator } from "@/lib/i18n/client"
import type { MessageKey } from "@/lib/i18n/messages"
import type { FormStep } from "./report-form-model"

const tips: Record<FormStep, MessageKey[]> = {
  item: ["reportForm.tipName", "reportForm.tipLanguage"],
  place: ["reportForm.tipPlace", "reportForm.tipTime"],
  details: ["reportForm.tipSecret", "reportForm.tipLanguage"],
  photo: ["reportForm.tipLight", "reportForm.tipClosed"],
  foundItem: ["reportForm.tipVague", "reportForm.tipLanguage"],
}

const privacy = [
  { icon: EyeIcon, text: "reportForm.privacyPublic" },
  { icon: ImageIcon, text: "reportForm.privacyPhoto" },
  { icon: LockSimpleIcon, text: "reportForm.privacyPrivate" },
] as const

/** Helper column of the report form: tips for the step in progress, and who sees what. */
export function ReportFormAside({ step }: { step?: FormStep }) {
  const { t } = useTranslator()
  return (
    <>
      {step && (
        <section>
          <h2><LightbulbIcon size={22} weight="fill" aria-hidden /> {t("reportForm.tipsTitle")}</h2>
          <ul>
            {tips[step].map((tip) => <li key={tip}>{t(tip)}</li>)}
          </ul>
        </section>
      )}
      <section>
        <h2><EyeSlashIcon size={22} weight="fill" aria-hidden /> {t("reportForm.privacyTitle")}</h2>
        <ul>
          {privacy.map(({ icon: Icon, text }) => (
            <li key={text}>
              <Icon size={20} aria-hidden />
              <span>{t(text)}</span>
            </li>
          ))}
        </ul>
      </section>
    </>
  )
}
