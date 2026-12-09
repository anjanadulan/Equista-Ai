"use client"

import { useTranslator } from "@/lib/i18n/client"
import { Combobox } from "@base-ui/react/combobox"
import { Select } from "@base-ui/react/select"
import { CaretDownIcon, CheckIcon } from "@phosphor-icons/react"
import { useRef, useState } from "react"
import { Elevated } from "./elevated"
import styles from "./workspace-controls.module.css"

export interface Choice {
  value: string
  label: string
}

type Props = {
  id: string
  name: string
  options: Choice[]
  value?: string
  defaultValue?: string
  onValueChange?: (value: string) => void
  required?: boolean
  "aria-invalid"?: boolean
  "aria-describedby"?: string
}

/** A real form control: Base UI serializes the option value, not the display label. */
export function ChoiceField({
  id,
  name,
  options,
  value,
  defaultValue = "",
  onValueChange,
  required,
  ...a11y
}: Props) {
  const { t } = useTranslator()
  const anchor = useRef<HTMLElement | null>(null)
  const [host, setHost] = useState<HTMLElement | null>(null)
  function onOpenChange(open: boolean) {
    if (open)
      setHost(
        anchor.current?.closest<HTMLElement>('[role="dialog"], .eq-theme') ??
          null
      )
  }
  if (options.length > 10) {
    const selected = (v: string) =>
      options.find((option) => option.value === v) ?? null
    return (
      <Combobox.Root<Choice>
        name={name}
        required={required}
        items={options}
        value={value === undefined ? undefined : selected(value)}
        defaultValue={selected(defaultValue)}
        onValueChange={(option) => onValueChange?.(option?.value ?? "")}
        isItemEqualToValue={(a, b) => a.value === b.value}
        itemToStringLabel={(option) => option.label}
        itemToStringValue={(option) => option.value}
        onOpenChange={onOpenChange}
      >
        <Combobox.InputGroup className={styles.inputGroup}>
          <Combobox.Input
            id={id}
            {...a11y}
            ref={(node) => {
              anchor.current = node
            }}
            autoComplete="off"
            placeholder={
              options.find((option) => !option.value)?.label ?? t("common.searchOptions")
            }
          />
          <Combobox.Trigger aria-label={t("common.showOptions")} className={styles.arrow}>
            <CaretDownIcon aria-hidden />
          </Combobox.Trigger>
        </Combobox.InputGroup>
        <Combobox.Portal container={host}>
          <Combobox.Positioner className={styles.positioner} sideOffset={4}>
            <Elevated offset={2} render={<Combobox.Popup className={styles.menu} />}>
              <Combobox.Empty className={styles.empty}>
                {t("common.noMatchingOptions")}
              </Combobox.Empty>
              <Combobox.List>
                {(option: Choice) => (
                  <Combobox.Item
                    key={option.value}
                    value={option}
                    className={styles.option}
                  >
                    <span>{option.label}</span>
                    <Combobox.ItemIndicator>
                      <CheckIcon aria-hidden />
                    </Combobox.ItemIndicator>
                  </Combobox.Item>
                )}
              </Combobox.List>
            </Elevated>
          </Combobox.Positioner>
        </Combobox.Portal>
      </Combobox.Root>
    )
  }
  return (
    <Select.Root<string>
      name={name}
      required={required}
      items={options}
      value={value}
      defaultValue={defaultValue}
      onValueChange={(next) => onValueChange?.(next ?? "")}
      onOpenChange={onOpenChange}
    >
      <Select.Trigger
        id={id}
        {...a11y}
        aria-required={required}
        ref={(node) => {
          anchor.current = node
        }}
        className={styles.trigger}
      >
        <Select.Value />
        <Select.Icon>
          <CaretDownIcon aria-hidden />
        </Select.Icon>
      </Select.Trigger>
      <Select.Portal container={host}>
        <Select.Positioner
          className={styles.positioner}
          alignItemWithTrigger={false}
          sideOffset={4}
        >
          <Elevated offset={2} render={<Select.Popup className={styles.menu} />}>
            <Select.List>
              {options.map((option) => (
                <Select.Item
                  key={option.value}
                  value={option.value}
                  label={option.label}
                  className={styles.option}
                >
                  <Select.ItemText>{option.label}</Select.ItemText>
                  <Select.ItemIndicator>
                    <CheckIcon aria-hidden />
                  </Select.ItemIndicator>
                </Select.Item>
              ))}
            </Select.List>
          </Elevated>
        </Select.Positioner>
      </Select.Portal>
    </Select.Root>
  )
}
