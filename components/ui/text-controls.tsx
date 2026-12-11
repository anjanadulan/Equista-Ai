import { Input as BaseInput } from "@base-ui/react/input"
import type { ComponentProps } from "react"
import styles from "./workspace-controls.module.css"

/** Text/date/search inputs retain their real native value and validation semantics. */
export function Input({ className, ...props }: ComponentProps<"input">) {
  return <BaseInput data-slot="input" className={[styles.textControl, className].filter(Boolean).join(" ")} {...props} />
}

export function Textarea({ className, ...props }: ComponentProps<"textarea">) {
  return <textarea data-slot="textarea" className={[styles.textControl, className].filter(Boolean).join(" ")} {...props} />
}

