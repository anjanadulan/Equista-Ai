import { CalendarBlankIcon, MapPinIcon } from "@phosphor-icons/react/dist/ssr"
import Link from "next/link"
import type { ReactNode } from "react"

import type { Translator } from "@/lib/i18n/messages"
import type { SafeListing } from "@/lib/reports/model"
import { localizePhotoOnly } from "@/lib/reports/photo-first"
import styles from "./browse.module.css"
import { ItemArt, Status } from "./ui"

function EventDate({ listing, translator }: { listing: SafeListing; translator: Translator }) {
  return (
    <time dateTime={listing.eventDate}>
      {translator.date(listing.eventDate, { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" })}
    </time>
  )
}

export function ListingFacts({ listing, translator }: { listing: SafeListing; translator: Translator }) {
  return (
    <span className={styles.facts}>
      <span><MapPinIcon size={17} aria-hidden /> {listing.zoneName}</span>
      <span><CalendarBlankIcon size={17} aria-hidden /> <EventDate listing={listing} translator={translator} /></span>
    </span>
  )
}

/** One row of a `styles.list`. */
export function ItemRow({ listing: stored, translator, extra }: {
  listing: SafeListing
  translator: Translator
  extra?: ReactNode
}) {
  const listing = localizePhotoOnly(stored, translator.t)
  return (
    <Link className={styles.row} href={"/workspace/search/" + listing.id}>
      <ItemArt listing={stored} />
      <strong>{listing.title}</strong>
      <span className={styles.tags}>
        <Status>{listing.kind}</Status>
        {extra}
      </span>
      <span className={styles.where}>
        <span>{listing.zoneName}</span>
        <EventDate listing={listing} translator={translator} />
      </span>
    </Link>
  )
}
