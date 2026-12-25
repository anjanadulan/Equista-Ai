import Link from "next/link"
import { ArrowRightIcon } from "@phosphor-icons/react/dist/ssr"
import styles from "./stats.module.css"

/** One row of plain numbers. */
export function Stats({ label, items }: {
  label: string
  items: { label: string; value: string; caption: string; href?: string }[]
}) {
  return (
    <ul className={styles.stats} aria-label={label}>
      {items.map((item) => (
        <li key={item.label}>
          <strong>{item.value}</strong>
          <span className={styles.label}>
            {item.href ? <Link href={item.href}>{item.label}<ArrowRightIcon size={16} aria-hidden /></Link> : item.label}
          </span>
          <small>{item.caption}</small>
        </li>
      ))}
    </ul>
  )
}
