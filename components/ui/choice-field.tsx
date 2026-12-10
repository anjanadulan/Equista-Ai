"use client"

import { useTranslator } from "@/lib/i18n/client"
import { Combobox } from "@base-ui/react/combobox"
import { Select } from "@base-ui/react/select"
import { CaretDownIcon, CheckIcon, MagnifyingGlassIcon } from "@phosphor-icons/react"
import { useRef, useState, useSyncExternalStore } from "react"
import { Elevated } from "./elevated"
import styles from "./workspace-controls.module.css"

export interface Choice {
  value: string
  label: string
  disabled?: boolean
}

type Props = {
  id: string
  name: string
  options: Choice[]
  value?: string
  defaultValue?: string
  onValueChange?: (value: string) => void
  required?: boolean
  disabled?: boolean
  readOnly?: boolean
  "aria-invalid"?: boolean
  "aria-describedby"?: string
}

function Match({ label, query }: { label: string; query: string }) {
  const needle = query.trim().normalize("NFC")
  const display = label.normalize("NFC")
  const index = display.toLocaleLowerCase().indexOf(needle.toLocaleLowerCase())
  if (!needle || index < 0) return label
  return <>{display.slice(0, index)}<mark>{display.slice(index, index + needle.length)}</mark>{display.slice(index + needle.length)}</>
}

function SearchableChoice({
  id, name, options, value, defaultValue, onValueChange, required, disabled, readOnly, ...a11y
}: Props) {
  const { t } = useTranslator()
  const [query, setQuery] = useState("")
  const anchor = useRef<HTMLButtonElement>(null)
  const [host, setHost] = useState<HTMLElement | null>(null)
  const selected = (key?: string) => options.find((option) => option.value === key) ?? null
  const placeholder = selected("")?.label ?? t("common.showOptions")
  const items = required ? options.filter((option) => option.value !== "") : options
  return (
    <Combobox.Root<Choice>
      name={name}
      required={required}
      disabled={disabled}
      readOnly={readOnly}
      items={items}
      value={value === undefined ? undefined : required && value === "" ? null : selected(value)}
      defaultValue={required && defaultValue === "" ? null : selected(defaultValue)}
      onValueChange={(option) => onValueChange?.(option?.value ?? "")}
      onInputValueChange={setQuery}
      isItemEqualToValue={(a, b) => a.value === b.value}
      itemToStringLabel={(option) => option.label}
      itemToStringValue={(option) => option.value}
      onOpenChange={(open) => {
        if (open) setHost(anchor.current?.closest<HTMLElement>('[role="dialog"], .eq-theme') ?? null)
      }}
    >
      <Combobox.Trigger id={id} ref={anchor} className={styles.trigger} {...a11y} aria-required={required}>
        <span><Combobox.Value placeholder={placeholder} /></span>
        <CaretDownIcon className={styles.caret} aria-hidden />
      </Combobox.Trigger>
      <Combobox.Portal container={host}>
        <Combobox.Positioner className={styles.positioner} sideOffset={6}>
          <Elevated offset={2} render={<Combobox.Popup className={styles.menu} />}>
            <div className={styles.popupSearch}>
              <MagnifyingGlassIcon size={17} aria-hidden />
              <Combobox.Input
                className={styles.textControl}
                autoComplete="off"
                aria-label={t("common.searchOptions")}
                placeholder={t("common.searchOptions")}
              />
            </div>
            <Combobox.Empty className={styles.empty}>{t("common.noMatchingOptions")}</Combobox.Empty>
            <Combobox.List className={styles.options}>
              {(option: Choice) => (
                <Combobox.Item key={option.value} value={option} disabled={option.disabled} className={styles.option}>
                  <span><Match label={option.label} query={query} /></span>
                  <Combobox.ItemIndicator className={styles.check}><CheckIcon aria-hidden /></Combobox.ItemIndicator>
                </Combobox.Item>
              )}
            </Combobox.List>
          </Elevated>
        </Combobox.Positioner>
      </Combobox.Portal>
    </Combobox.Root>
  )
}

/** Base UI serializes the option value in FormData. */
export function ChoiceField(props: Props) {
  const { id, name, options, value, defaultValue = "", onValueChange, required, disabled, readOnly, ...a11y } = props
  const anchor = useRef<HTMLButtonElement>(null)
  const [host, setHost] = useState<HTMLElement | null>(null)
  if (options.length > 10) return <SearchableChoice {...props} defaultValue={defaultValue} />
  const placeholder = required ? options.find((option) => option.value === "") : undefined
  const items = placeholder ? options.filter((option) => option !== placeholder) : options
  return (
    <Select.Root<string>
      name={name}
      required={required}
      disabled={disabled}
      readOnly={readOnly}
      items={items}
      value={placeholder && value === "" ? null : value}
      defaultValue={placeholder && defaultValue === "" ? null : defaultValue}
      onValueChange={(next) => onValueChange?.(next ?? "")}
      onOpenChange={(open) => {
        if (open) setHost(anchor.current?.closest<HTMLElement>('[role="dialog"], .eq-theme') ?? null)
      }}
    >
      <Select.Trigger id={id} ref={anchor} className={styles.trigger} {...a11y} aria-required={required}>
        <Select.Value placeholder={placeholder?.label} />
        <Select.Icon className={styles.caret}><CaretDownIcon aria-hidden /></Select.Icon>
      </Select.Trigger>
      <Select.Portal container={host}>
        <Select.Positioner className={styles.positioner} alignItemWithTrigger={false} sideOffset={6}>
          <Elevated offset={2} render={<Select.Popup className={styles.menu} />}>
            <Select.List className={styles.options}>
              {items.map((option) => (
                <Select.Item key={option.value} value={option.value} label={option.label} disabled={option.disabled} className={styles.option}>
                  <Select.ItemText>{option.label}</Select.ItemText>
                  <Select.ItemIndicator className={styles.check}><CheckIcon aria-hidden /></Select.ItemIndicator>
                </Select.Item>
              ))}
            </Select.List>
          </Elevated>
        </Select.Positioner>
      </Select.Portal>
    </Select.Root>
  )
}

const subscribe = () => () => {}

/** Keep GET filters usable before JavaScript loads. */
export function SearchChoice({ id, name, options, defaultValue }: Pick<Props, "id" | "name" | "options" | "defaultValue">) {
  const hydrated = useSyncExternalStore(subscribe, () => true, () => false)
  const initialValue = options.find((option) => option.value === defaultValue)?.value ?? options[0]?.value
  if (hydrated) {
    return <ChoiceField id={id} name={name} options={options} defaultValue={initialValue} />
  }
  return (
    <select id={id} name={name} defaultValue={initialValue}>
      {options.map((option) => <option key={option.value} value={option.value} disabled={option.disabled}>{option.label}</option>)}
    </select>
  )
}
