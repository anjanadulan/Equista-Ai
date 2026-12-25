"use client"

import Form from "next/form"
import { useRouter } from "next/navigation"
import { MagnifyingGlassIcon } from "@phosphor-icons/react"
import { useState, useTransition } from "react"

import { ChoiceField } from "@/components/ui/choice-field"
import { SearchFilters } from "@/components/ui/search-filters"
import { useTranslator } from "@/lib/i18n/client"
import { MAX_KEYWORD_LENGTH, type ListingFilters } from "@/lib/reports/model"
import { searchHref } from "./search-href"
import { Action, Field } from "./ui"
import styles from "./browse.module.css"

type Option = { value: string; label: string }

/** A value people can change before it is applied. It follows the address when that changes. */
function useDraft<T>(applied: T) {
  const [draft, setDraft] = useState({ applied, value: applied })
  if (draft.applied !== applied) {
    setDraft({ applied, value: applied })
    return [applied, (value: T) => setDraft({ applied, value })] as const
  }
  return [draft.value, (value: T) => setDraft({ applied, value })] as const
}

/** Hidden fields keep the other choices when one form is sent. */
function Keep({ filters, fields }: { filters: ListingFilters; fields: ("q" | "kind" | "category" | "zone")[] }) {
  return fields.map((field) =>
    filters[field] ? <input key={field} type="hidden" name={field} value={filters[field]} /> : null
  )
}

export function BrowseSearch({ filters }: { filters: ListingFilters }) {
  const { t } = useTranslator()
  const [text, setText] = useDraft(filters.q)
  return (
    <Form action="/workspace/search" role="search" className={styles.search}>
      <Keep filters={filters} fields={["kind", "category", "zone"]} />
      <label htmlFor="item-search" className="eq-sr-only">{t("search.searchLabel")}</label>
      <MagnifyingGlassIcon className={styles.searchIcon} size={24} aria-hidden />
      <input
        id="item-search"
        name="q"
        type="search"
        enterKeyHint="search"
        autoComplete="off"
        placeholder={t("search.searchPlaceholder")}
        aria-describedby="item-search-languages"
        maxLength={MAX_KEYWORD_LENGTH}
        value={text}
        onChange={(event) => setText(event.currentTarget.value)}
      />
      <Action type="submit" aria-label={t("search.search")}>
        <MagnifyingGlassIcon className={styles.searchGo} size={20} weight="bold" aria-hidden />
        <span>{t("search.search")}</span>
      </Action>
    </Form>
  )
}

export function BrowseFilters({ filters, categories, zones }: {
  filters: ListingFilters
  categories: Option[]
  zones: Option[]
}) {
  const { t } = useTranslator()
  const router = useRouter()
  const [pending, startTransition] = useTransition()
  const [category, setCategory] = useDraft(filters.category)
  const [zone, setZone] = useDraft(filters.zone)

  function change(next: Partial<ListingFilters>) {
    // On a phone the filters are in a sheet that has its own button.
    if (window.matchMedia("(max-width: 48rem)").matches) return
    startTransition(() => router.push(searchHref({ ...filters, ...next })))
  }

  return (
    <SearchFilters activeCount={Number(Boolean(filters.category)) + Number(Boolean(filters.zone))}>
      <Form action="/workspace/search" className={styles.filters} aria-busy={pending}>
        <Keep filters={filters} fields={["q", "kind"]} />
        <Field id="item-category" label={t("search.category")}>
          <ChoiceField
            id="item-category"
            name="category"
            value={category}
            onValueChange={(value) => {
              setCategory(value)
              change({ category: value })
            }}
            options={[{ value: "", label: t("search.allCategories") }, ...categories]}
          />
        </Field>
        <Field id="item-zone" label={t("search.campusZone")}>
          <ChoiceField
            id="item-zone"
            name="zone"
            value={zone}
            onValueChange={(value) => {
              setZone(value)
              change({ zone: value })
            }}
            options={[{ value: "", label: t("search.allZones") }, ...zones]}
          />
        </Field>
        <Action type="submit" className={styles.showItems}>{t("search.showItems")}</Action>
      </Form>
    </SearchFilters>
  )
}
