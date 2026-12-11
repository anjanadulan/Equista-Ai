import type { ReactNode } from "react"

import styles from "./form-page-layout.module.css"

// Two-column form page: the form fills the left column and an optional helper
// column sits beside it on wide screens (>=1200px), below it on tablets and phones.
export function FormPageLayout({
  children,
  aside,
}: {
  children: ReactNode
  aside?: ReactNode
}) {
  return (
    <div className={styles.layout} data-has-aside={aside ? "" : undefined}>
      <div className={styles.main}>{children}</div>
      {aside && <aside className={styles.aside}>{aside}</aside>}
    </div>
  )
}
