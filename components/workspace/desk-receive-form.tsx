"use client"

import { useActionState, useState } from "react"
import { TrayArrowDownIcon } from "@phosphor-icons/react"
import { receiveDeskItem, type ReceiveResult } from "@/app/workspace/(workspace)/claim-actions"
import { ChoiceField } from "@/components/ui/choice-field"
import { useToast } from "@/components/ui/toast"
import type { DeskLocation } from "@/lib/desk/repository"
import { useTranslator } from "@/lib/i18n/client"
import { Action, ActionLink, Callout, ChoiceCard, ChoiceGroup, Field, fieldA11y, FormFeedback } from "./ui"
import styles from "./desk-handover.module.css"

/** More storage places than this are easier to pick from a searchable list. */
const PLACE_CARDS = 6

/** Records that the finder brought an item that was reported online. */
export function DeskReceiveForm({ id, detail, locations }: {
  id: string
  detail: string
  locations: DeskLocation[]
}) {
  const { t } = useTranslator()
  const toast = useToast()
  const [result, action, pending] = useActionState(async (state: ReceiveResult, data: FormData) => {
    const next = await receiveDeskItem(state, data)
    // The reloaded page shows the storage place instead of this form.
    if (next.elsewhere) toast({ message: "errors.action.itemReceivedElsewhere", tone: "error" })
    return next
  }, {})
  const places = locations.filter(({ active }) => active)
  const [place, setPlace] = useState(places.length === 1 ? places[0].id : "")
  const error = result.error?.fields?.locationId
  return (
    <section className={styles.panel} aria-labelledby="receive-title">
      <header>
        <h2 id="receive-title">{t("receiving.title")}</h2>
        <p>{detail}</p>
      </header>
      {places.length === 0 ? (
        <Callout tone="warning" title={t("desk.addAStorageLocationFirst")}
          action={<ActionLink href="/workspace/desk/locations">{t("dash.needStorage")}</ActionLink>} />
      ) : (
        <form action={action} className={styles.form} noValidate>
          <input type="hidden" name="id" value={id} />
          {places.length <= PLACE_CARDS ? (
            <ChoiceGroup legend={t("desk.storageLocation")} error={error}>
              {places.map(({ id, name }) => (
                <ChoiceCard key={id} name="locationId" value={id} title={name} required
                  defaultChecked={id === place} onChange={() => setPlace(id)} />
              ))}
            </ChoiceGroup>
          ) : (
            <Field id="receive-place" label={t("desk.storageLocation")} error={error}>
              <ChoiceField {...fieldA11y("receive-place", error)} name="locationId" value={place} onValueChange={setPlace}
                options={[
                  { value: "", label: t("desk.chooseStorage") },
                  ...places.map(({ id, name }) => ({ value: id, label: name })),
                ]} />
            </Field>
          )}
          <FormFeedback error={result.error ?? null} />
          <Action type="submit" className={styles.confirm} disabled={pending}>
            <TrayArrowDownIcon size={22} weight="fill" aria-hidden />
            {pending ? t("common.saving") : t("receiving.submit")}
          </Action>
        </form>
      )}
    </section>
  )
}
