"use client"

import {
  ArrowLeftIcon,
  ArrowsClockwiseIcon,
  CaretDownIcon,
  CircleNotchIcon,
  CubeIcon,
  EyeSlashIcon,
  MagnifyingGlassIcon,
  SunIcon,
  TrashIcon,
} from "@phosphor-icons/react"
import Link from "next/link"
import { startTransition, useActionState, useEffect, useRef, useState } from "react"

import { ChoiceField } from "@/components/ui/choice-field"
import { FileDrop } from "@/components/ui/file-drop"
import { ItemRow } from "@/components/workspace/browse-card"
import styles from "@/components/workspace/browse.module.css"
import { CoverPrompt, PhotoCovering, useReportPhoto } from "@/components/workspace/report-form-photo"
import {
  Action,
  ActionLink,
  Callout,
  EmptyState,
  Field,
  fieldA11y,
  Tag,
} from "@/components/workspace/ui"
import { useTranslator } from "@/lib/i18n/client"
import type { MessageKey } from "@/lib/i18n/messages"
import { PHOTO_TYPES } from "@/lib/reports/model"
import { searchByPhoto } from "./actions"

type Option = { id: string; name: string }

const choices = (items: Option[], all: string) => [
  { value: "", label: all },
  ...items.map(({ id, name }) => ({ value: id, label: name })),
]

export function PhotoSearchForm({
  categories,
  zones,
}: {
  categories: Option[]
  zones: Option[]
}) {
  const translator = useTranslator()
  const { t } = translator
  const [state, search, pending] = useActionState(searchByPhoto, {})
  const chosen = useReportPhoto()
  const { photo, covers, working: preparing } = chosen
  const [missing, setMissing] = useState(false)
  const picker = useRef<HTMLInputElement>(null)
  const preview = useRef<HTMLDivElement>(null)
  const outcome = useRef<HTMLHeadingElement>(null)
  const original = photo?.original

  useEffect(() => {
    if (original) preview.current?.focus({ preventScroll: true })
  }, [original])

  useEffect(() => {
    if (state.results) outcome.current?.focus()
  }, [state])

  function choose(file: File | undefined) {
    setMissing(false)
    void chosen.choose(file)
  }

  const busy = pending || preparing
  const problem: MessageKey | null = chosen.problem ?? (missing ? "search.photoFirst" : null)
  const message = problem ? t(problem) : undefined
  const results = pending ? undefined : state.results
  const close = results?.filter((listing) => listing.band === "High photo similarity") ?? []
  const others = results?.filter((listing) => !close.includes(listing)) ?? []

  return (
    <div className={styles.page}>
      <Link className="eq-back" href="/workspace/search">
        <ArrowLeftIcon size={16} aria-hidden /> {t("search.searchWords")}
      </Link>
      <header className="eq-page-heading">
        <div>
          <h1>{t("search.withPhoto")}</h1>
          <p>{t("search.photoDetail")}</p>
        </div>
      </header>

      <div className={styles.photoSearch}>
        <form
          className={styles.photoForm}
          aria-busy={busy}
          onSubmit={async (event) => {
            event.preventDefault()
            if (busy) return
            if (!photo) return setMissing(true)
            const data = new FormData(event.currentTarget)
            const file = await chosen.settle()
            if (!file) return
            data.set("photo", file)
            startTransition(() => search(data))
          }}
        >
          {photo && covers ? (
            <PhotoCovering state={chosen} disabled={busy} />
          ) : photo ? (
            <div ref={preview} tabIndex={-1} className={styles.photoPreview} role="group" aria-label={t("search.yourPhoto")}>
              {/* A local object URL of the exact file that is sent. */}
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={photo.url} alt={t("search.yourPhoto")} />
              <div>
                <input
                  ref={picker}
                  type="file"
                  accept={PHOTO_TYPES.join(",")}
                  hidden
                  onChange={(event) => {
                    const file = event.currentTarget.files?.[0]
                    event.currentTarget.value = ""
                    choose(file)
                  }}
                />
                <Action variant="secondary" disabled={busy} onClick={() => picker.current?.click()}>
                  <ArrowsClockwiseIcon size={18} aria-hidden /> {t("photoField.another")}
                </Action>
                <Action variant="secondary" disabled={busy} onClick={chosen.clear}>
                  <TrashIcon size={18} aria-hidden /> {t("photoField.remove")}
                </Action>
              </div>
            </div>
          ) : (
            <Field id="search-photo" label={t("photoField.label")} error={message}>
              {/* No `name`: only the smaller copy is sent. */}
              <FileDrop
                {...fieldA11y("search-photo", message)}
                key={preparing ? "working" : "ready"}
                accept={PHOTO_TYPES.join(",")}
                disabled={busy}
                large
                onFileChange={(file) => choose(file)}
              />
            </Field>
          )}
          {photo && !covers && <CoverPrompt state={chosen} disabled={busy} />}
          {photo && message && <p className="eq-form-error" role="alert">{message}</p>}

          <details className={styles.narrow} inert={chosen.settling}>
            <summary><CaretDownIcon size={18} aria-hidden /> {t("search.narrow")}</summary>
            <div>
              <Field id="photo-category" label={t("search.category")}>
                <ChoiceField id="photo-category" name="category" options={choices(categories, t("search.allCategories"))} />
              </Field>
              <Field id="photo-zone" label={t("search.campusZone")}>
                <ChoiceField id="photo-zone" name="zone" options={choices(zones, t("search.allZones"))} />
              </Field>
            </div>
          </details>

          {!covers && <div className={styles.photoGo}>
            <Action type="submit" disabled={busy} aria-describedby="photo-search-consent">
              {busy
                ? <CircleNotchIcon className="eq-spinner" size={20} aria-hidden />
                : <MagnifyingGlassIcon size={20} weight="bold" aria-hidden />}
              {t(preparing ? "photoField.preparing" : pending ? "search.photoSearching" : "search.photoGo")}
            </Action>
            <p id="photo-search-consent">{t("search.photoPrivacy")}</p>
          </div>}
        </form>

        <aside className={styles.tips} aria-labelledby="photo-tips">
          <h2 id="photo-tips">{t("search.photoTips")}</h2>
          <ul>
            <li><CubeIcon size={24} weight="duotone" aria-hidden /> {t("search.photoTip1")}</li>
            <li><SunIcon size={24} weight="duotone" aria-hidden /> {t("search.photoTip2")}</li>
            <li><EyeSlashIcon size={24} weight="duotone" aria-hidden /> {t("search.photoTip3")}</li>
          </ul>
        </aside>
      </div>

      {!pending && state.error && (
        <Callout
          live
          tone="warning"
          title={t("search.photoFailed")}
          action={<ActionLink variant="secondary" href="/workspace/search">{t("search.searchWords")}</ActionLink>}
        >
          {state.error}
        </Callout>
      )}

      {results && (
        <section className={styles.results} aria-labelledby="photo-results">
          <div className={styles.resultsHead}>
            <h2 id="photo-results" ref={outcome} tabIndex={-1}>
              {close.length ? t("search.photoResults", { count: close.length }) : t("search.photoNoResults")}
            </h2>
            {close.length > 0 && <p>{t("search.photoResultsHint")}</p>}
          </div>
          {close.length ? (
            <ul className={styles.list}>
              {close.map((listing) => (
                <li key={listing.id}>
                  <ItemRow
                    listing={listing}
                    translator={translator}
                    extra={<Tag tone="orange">{t("search.looksClose")}</Tag>}
                  />
                </li>
              ))}
            </ul>
          ) : (
            <EmptyState
              title={t("search.photoNone")}
              detail={t("search.lostKeepLooking")}
              action={<ActionLink href="/workspace/reports/new?kind=Lost">{t("dash.lostAction")}</ActionLink>}
            />
          )}
          {/* Weak results are usually other things, so they stay out of the way. */}
          {others.length > 0 && (
            <details className={styles.others}>
              <summary>
                <CaretDownIcon size={18} aria-hidden /> {t("search.photoOthers", { count: others.length })}
              </summary>
              <ul className={styles.list}>
                {others.map((listing) => (
                  <li key={listing.id}><ItemRow listing={listing} translator={translator} /></li>
                ))}
              </ul>
            </details>
          )}
        </section>
      )}
    </div>
  )
}
