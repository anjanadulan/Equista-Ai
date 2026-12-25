"use client"

import { ArrowLeftIcon } from "@phosphor-icons/react"
import Image from "next/image"
import Link from "next/link"
import type { ReactNode } from "react"

import { useTranslator } from "@/lib/i18n/client"
import type { ItemKind } from "@/lib/workspace/model"
import { Stepper } from "./ui"
import styles from "./report-form.module.css"

export const foundStepNames = [
  "reportForm.stepPhoto",
  "reportForm.stepFoundItem",
  "reportForm.stepSecret",
  "reportForm.stepDone",
] as const
export const lostStepNames = [
  "reportForm.stepItem",
  "reportForm.stepPlace",
  "reportForm.stepDetails",
] as const

/** Shared page of the report screens: coloured heading, progress line, form and helper column. */
export function ReportFormFrame({
  kind,
  title,
  lead,
  back,
  extra,
  compact = false,
  step,
  aside,
  children,
}: {
  kind: ItemKind
  title: string
  lead: string
  back: { href: string; label: string }
  extra?: ReactNode
  /** A lower heading for later steps, so the question stays near the top. */
  compact?: boolean
  /** Zero-based. Leave out when the form has no steps. */
  step?: number
  aside?: ReactNode
  children: ReactNode
}) {
  const { t } = useTranslator()
  const names = kind === "Lost" ? lostStepNames : foundStepNames
  return (
    <div className={styles.page}>
      <header className={styles.hero} data-kind={kind} data-compact={compact || undefined}>
        <Link className="eq-back" href={back.href}>
          <ArrowLeftIcon size={16} aria-hidden /> {back.label}
        </Link>
        <div>
          <h1>{title}</h1>
          <p>{lead}</p>
          {extra}
        </div>
        <Image
          src={kind === "Lost" ? "/art/backpack.webp" : "/art/pip.webp"}
          alt=""
          width={180}
          height={180}
          loading="eager"
          unoptimized
        />
      </header>
      <section className={styles.body}>
        {step !== undefined && (
          <Stepper steps={names.map((name) => t(name))} current={step} label={t("reportForm.steps")} />
        )}
        <div className={styles.columns} data-has-aside={aside ? "" : undefined}>
          <div className={styles.main}>{children}</div>
          {aside && <aside className={styles.aside}>{aside}</aside>}
        </div>
      </section>
    </div>
  )
}
