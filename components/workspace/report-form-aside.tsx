"use client"

import {
  CameraIcon,
  HandshakeIcon,
  LightbulbIcon,
  MagnifyingGlassIcon,
  MapPinIcon,
  ShieldCheckIcon,
  SparkleIcon,
  ClipboardTextIcon,
} from "@phosphor-icons/react"

import { useTranslator } from "@/lib/i18n/client"
import { PastelCard } from "./ui"
import styles from "./form-page-layout.module.css"

// Helper column for the "Report an item" form: how matching works, tips and privacy.
export function ReportFormAside() {
  const { t } = useTranslator()
  const steps = [
    { icon: <ClipboardTextIcon size={20} aria-hidden />, title: t("reports.helpStep1Title"), text: t("reports.helpStep1Text") },
    { icon: <SparkleIcon size={20} aria-hidden />, title: t("reports.helpStep2Title"), text: t("reports.helpStep2Text") },
    { icon: <HandshakeIcon size={20} aria-hidden />, title: t("reports.helpStep3Title"), text: t("reports.helpStep3Text") },
  ]
  const tips = [
    { icon: <CameraIcon size={16} aria-hidden />, text: t("reports.helpTip1") },
    { icon: <LightbulbIcon size={16} aria-hidden />, text: t("reports.helpTip2") },
    { icon: <MapPinIcon size={16} aria-hidden />, text: t("reports.helpTip3") },
    { icon: <MagnifyingGlassIcon size={16} aria-hidden />, text: t("reports.helpTip4") },
  ]

  return (
    <>
      <PastelCard tone="lavender" className={styles.helper}>
        <h2 className={styles.helperTitle}>{t("reports.helpHowItWorks")}</h2>
        <ol className={styles.steps}>
          {steps.map((step, index) => (
            <li className={styles.step} key={index}>
              <span className={styles.stepIcon}>{step.icon}</span>
              <div>
                <span className={styles.stepLabel}>{index + 1}</span>
                <span className={styles.stepTitle}>{step.title}</span>
                <p className={styles.stepText}>{step.text}</p>
              </div>
            </li>
          ))}
        </ol>
      </PastelCard>

      <PastelCard tone="mint" className={styles.helper}>
        <h2 className={styles.helperTitle}>{t("reports.helpTipsTitle")}</h2>
        <ul className={styles.tips}>
          {tips.map((tip, index) => (
            <li className={styles.tip} key={index}>{tip.text}</li>
          ))}
        </ul>
      </PastelCard>

      <PastelCard tone="pink" className={styles.helper}>
        <span className={styles.privacyIcon} aria-hidden>
          <ShieldCheckIcon size={20} />
        </span>
        <h2 className={styles.privacyTitle}>{t("reports.helpPrivacyTitle")}</h2>
        <p className={styles.privacyText}>{t("reports.helpPrivacyText")}</p>
      </PastelCard>
    </>
  )
}
