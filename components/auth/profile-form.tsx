"use client"

import { useActionState, useState } from "react"
import styles from "@/app/account/account.module.css"
import { saveDisplayName } from "@/app/account/actions"
import { Input } from "@/components/ui/text-controls"
import { Action, Field, fieldA11y } from "@/components/workspace/ui"
import work from "@/components/workspace/work.module.css"
import { useTranslator } from "@/lib/i18n/client"

export function ProfileForm({ name }: { name: string }) {
  const { t } = useTranslator()
  const [result, action, pending] = useActionState(saveDisplayName, {})
  const [value, setValue] = useState(name)

  return (
    <section className={styles.setting} aria-labelledby="profile-heading">
      <header><h2 id="profile-heading">{t("forms.profile")}</h2><p>{t("forms.profileDescription")}</p></header>
      <form className={work.inline} action={action} noValidate>
        <Field id="profile-name" label={t("auth.displayName")} error={result.error}>
          <Input
            {...fieldA11y("profile-name", result.error)}
            name="name"
            autoComplete="name"
            value={value}
            onChange={(event) => setValue(event.target.value)}
            required
            maxLength={80}
          />
        </Field>
        <Action type="submit" disabled={pending || value.trim() === name}>
          {pending ? t("auth.saving") : t("auth.saveDisplayName")}
        </Action>
        {result.saved && <p className="eq-form-success" role="status">{t("auth.displayNameSaved")}</p>}
      </form>
    </section>
  )
}
