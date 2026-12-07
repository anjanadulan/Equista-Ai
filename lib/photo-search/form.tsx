"use client"

import { useTranslator } from "@/lib/i18n/client"
import { displayValue } from "@/lib/i18n/labels"
import Link from "next/link"
import { useActionState } from "react"
import { searchByPhoto } from "./actions"

type Option = { id: string; name: string }

export function PhotoSearchForm({
  categories,
  zones,
}: {
  categories: Option[]
  zones: Option[]
}) {
  const translator = useTranslator()
  const { t } = translator
  const [state, action, pending] = useActionState(searchByPhoto, {})
  return (
    <section className="eq-detail-panel">
      <h1>{t("search.searchByPhoto")}</h1>
      <Link href="/workspace/search">{t("search.keywordSearch")}</Link>
      <form action={action}>
        <p id="photo-search-consent">{t("search.yourPhotoIsSentToOurImage")}</p>
        <label>
          {t("search.photo")}
          <input
            name="photo"
            type="file"
            accept="image/jpeg,image/png,image/webp"
            aria-describedby="photo-search-consent"
            required
          />
        </label>
        <label>
          {t("search.category")}
          <select name="category">
            <option value="">{t("search.allCategories")}</option>
            {categories.map(({ id, name }) => (
              <option key={id} value={id}>
                {name}
              </option>
            ))}
          </select>
        </label>
        <label>
          {t("search.campusZone")}
          <select name="zone">
            <option value="">{t("search.allZones")}</option>
            {zones.map(({ id, name }) => (
              <option key={id} value={id}>
                {name}
              </option>
            ))}
          </select>
        </label>
        <button type="submit" disabled={pending}>
          {pending ? t("search.searching") : t("search.searchByPhoto")}
        </button>
      </form>
      {state.error && <p role="alert">{state.error}</p>}
      {state.results &&
        (state.results.length ? (
          <ul className="eq-list">
            {state.results.map((listing) => (
              <li key={listing.id}>
                <Link
                  className="eq-row eq-row-link"
                  href={"/workspace/search/" + listing.id}
                >
                  <div>
                    <strong>{listing.title}</strong>
                    <p>{listing.summary}</p>
                    <small>{listing.zoneName}</small>
                  </div>
                  <span>{displayValue(translator, listing.band)}</span>
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <p role="status">{t("search.noFoundItemsWithMatchingPhotos")}</p>
        ))}
    </section>
  )
}
