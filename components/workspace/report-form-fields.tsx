"use client"

import { useTranslator } from "@/lib/i18n/client"
import { ChoiceField } from "@/components/ui/choice-field"
import { Input, Textarea } from "@/components/ui/text-controls"
import type { ReportError } from "@/lib/reports/model"
import { PHOTO_FIRST_CATEGORY, PHOTO_FIRST_ZONE } from "@/lib/reports/photo-first"
import type { ItemKind, TaxonomyItem } from "@/lib/workspace/model"
import type { CampusZone } from "./campus-map-data"
import { CampusMap } from "./campus-map"
import {
  timePicks,
  type ReportFields,
  type SuggestedFields,
  type TimePick,
} from "./report-form-model"
import { Field, fieldA11y, Tag } from "./ui"
import styles from "./report-form.module.css"

const pickNames = {
  now: "reportForm.now",
  morning: "reportForm.morning",
  yesterday: "reportForm.yesterday",
  twoDays: "reportForm.twoDays",
} as const satisfies Record<TimePick, string>

/** Active items, plus the one an edited report already uses. The photo-only rows are never offered. */
function choices(items: TaxonomyItem[], previous: string | undefined, placeholder: string, retired: string) {
  return [
    { value: "", label: placeholder },
    ...items
      .filter(({ id, active }) =>
        id !== PHOTO_FIRST_CATEGORY && id !== PHOTO_FIRST_ZONE && (active || id === previous))
      .map(({ id, name, active }) => ({ value: id, label: name + (active ? "" : retired) })),
  ]
}

export type FieldsProps = {
  kind: ItemKind
  fields: ReportFields
  errors: NonNullable<ReportError["fields"]>
  disabled: boolean
  onChange: (values: Partial<ReportFields>) => void
}

function Suggested() {
  const { t } = useTranslator()
  return (
    <p className={styles.suggested}>
      <Tag tone="orange">{t("secretQuestions.suggestion")}</Tag> {t("photoAssist.suggested")}
    </p>
  )
}

export function ItemFields({
  fields, errors, disabled, onChange, categories, previous, suggested = {},
}: FieldsProps & {
  categories: TaxonomyItem[]
  /** The category saved with an edited report. */
  previous?: string
  suggested?: SuggestedFields
}) {
  const { t } = useTranslator()
  return (
    <div className={styles.fields}>
      <Field id="report-title" label={t("reportForm.name")} hint={t("reportForm.nameHint")} error={errors.title}>
        <Input
          {...fieldA11y("report-title", errors.title, true)}
          value={fields.title}
          onChange={(event) => onChange({ title: event.currentTarget.value })}
          placeholder={t("reportForm.namePlaceholder")}
          disabled={disabled}
          required
          maxLength={90}
        />
        {fields.title && fields.title === suggested.title && <Suggested />}
      </Field>
      <Field id="report-category" label={t("reportForm.category")} error={errors.categoryId}>
        <ChoiceField
          {...fieldA11y("report-category", errors.categoryId)}
          name="categoryId"
          value={fields.categoryId}
          onValueChange={(categoryId) => onChange({ categoryId })}
          disabled={disabled}
          required
          options={choices(categories, previous, t("reports.chooseACategory"), t("reports.retired"))}
        />
        {fields.categoryId && fields.categoryId === suggested.categoryId && <Suggested />}
      </Field>
    </div>
  )
}

export function PlaceFields({ fields, errors, disabled, onChange, zones, previous }: FieldsProps & {
  zones: CampusZone[]
  previous?: string
}) {
  const { t } = useTranslator()
  const mapChoices = zones
    .filter(({ id, active }) => active || id === previous)
    // Two zones can share a shape: the chosen one wins, then an active one.
    .sort((a, b) =>
      Number(b.id === fields.zoneId) - Number(a.id === fields.zoneId) ||
      Number(b.active) - Number(a.active))
    .flatMap(({ id, name, active, mapShapeId }) =>
      mapShapeId ? [{ shapeId: mapShapeId, value: id, label: name + (active ? "" : t("reports.retired")) }] : [])
  return (
    <div className={styles.place}>
      <Field
        id="report-zone"
        label={t("reportForm.place")}
        hint={mapChoices.length ? t("reportForm.placeHint") : undefined}
        error={errors.zoneId}
      >
        <ChoiceField
          {...fieldA11y("report-zone", errors.zoneId, mapChoices.length > 0)}
          name="zoneId"
          value={fields.zoneId}
          onValueChange={(zoneId) => onChange({ zoneId })}
          disabled={disabled}
          required
          options={choices(zones, previous, t("reportForm.choosePlace"), t("reports.retired"))}
        />
      </Field>
      {mapChoices.length > 0 && (
        <CampusMap
          choices={mapChoices}
          value={fields.zoneId}
          onChange={(zoneId) => onChange({ zoneId })}
          disabled={disabled}
        />
      )}
    </div>
  )
}

export function TimeFields({ fields, errors, disabled, onChange, now, picks = true }: FieldsProps & {
  /** Campus time when the page was opened, like "2026-12-25T18:04". */
  now: string
  picks?: boolean
}) {
  const { t } = useTranslator()
  return (
    <div className={styles.when}>
      {picks && (
        <div className={styles.picks} role="group" aria-label={t("reportForm.when")}>
          <strong aria-hidden>{t("reportForm.when")}</strong>
          <div>
            {timePicks(now).map(({ id, value }) => (
              <button
                key={id}
                type="button"
                aria-pressed={fields.eventAt === value}
                disabled={disabled}
                onClick={() => onChange({ eventAt: value })}
              >
                {t(pickNames[id])}
              </button>
            ))}
          </div>
        </div>
      )}
      <Field id="report-date" label={t("reportForm.exactTime")} hint={t("reports.useSriLankaTime")} error={errors.eventAt}>
        <Input
          {...fieldA11y("report-date", errors.eventAt, true)}
          type="datetime-local"
          value={fields.eventAt}
          onChange={(event) => onChange({ eventAt: event.currentTarget.value })}
          disabled={disabled}
          max={now}
          required
        />
      </Field>
    </div>
  )
}

export function PublicTextField({ fields, errors, disabled, onChange }: FieldsProps) {
  const { t } = useTranslator()
  return (
    <Field id="report-summary" label={t("reportForm.publicText")} hint={t("reportForm.publicHint")} error={errors.summary} optional>
      <Textarea
        {...fieldA11y("report-summary", errors.summary, true)}
        value={fields.summary}
        onChange={(event) => onChange({ summary: event.currentTarget.value })}
        placeholder={t("reportForm.publicPlaceholder")}
        disabled={disabled}
        maxLength={240}
        rows={3}
      />
    </Field>
  )
}

export function PrivateTextField({ kind, fields, errors, disabled, onChange, editing = false }: FieldsProps & {
  /** The hint about early proof is only true for a new report. */
  editing?: boolean
}) {
  const { t } = useTranslator()
  return (
    <Field
      id="report-details"
      label={t("reportForm.privateText")}
      hint={t(kind === "Lost" && !editing ? "reportForm.privateHint" : "reportForm.privateHintFound")}
      error={errors.details}
      optional
    >
      <Textarea
        {...fieldA11y("report-details", errors.details, true)}
        value={fields.details}
        onChange={(event) => onChange({ details: event.currentTarget.value })}
        placeholder={t("reportForm.privatePlaceholder")}
        disabled={disabled}
        maxLength={1200}
        rows={3}
      />
    </Field>
  )
}
