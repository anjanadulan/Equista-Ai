"use client"

import Link from "next/link"
import { useActionState } from "react"
import { searchByPhoto } from "./actions"

type Option = { id: string; name: string }

export function PhotoSearchForm({ categories, zones }: { categories: Option[]; zones: Option[] }) {
  const [state, action, pending] = useActionState(searchByPhoto, {})
  return (
    <section className="eq-detail-panel">
      <h1>Search by photo</h1>
      <Link href="/workspace/search">Keyword search</Link>
      <form action={action}>
        <p id="photo-search-consent">Your photo is sent to our image-matching provider to compare with found items and is not saved.</p>
        <label>
          Photo
          <input name="photo" type="file" accept="image/jpeg,image/png,image/webp" aria-describedby="photo-search-consent" required />
        </label>
        <label>
          Category
          <select name="category">
            <option value="">All categories</option>
            {categories.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
          </select>
        </label>
        <label>
          Campus zone
          <select name="zone">
            <option value="">All zones</option>
            {zones.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
          </select>
        </label>
        <button type="submit" disabled={pending}>{pending ? "Searching…" : "Search by photo"}</button>
      </form>
      {state.error && <p role="alert">{state.error}</p>}
      {state.results && (
        state.results.length ? (
          <ul className="eq-list">
            {state.results.map((listing) => (
              <li key={listing.id}>
                <Link className="eq-row eq-row-link" href={"/workspace/search/" + listing.id}>
                  <div><strong>{listing.title}</strong><p>{listing.summary}</p><small>{listing.zoneName}</small></div>
                  <span>{listing.band}</span>
                </Link>
              </li>
            ))}
          </ul>
        ) : <p role="status">No found items with matching photos.</p>
      )}
    </section>
  )
}
