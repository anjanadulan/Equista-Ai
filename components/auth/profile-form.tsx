"use client"

import { useTranslator } from "@/lib/i18n/client"
import { useActionState, useState } from "react"
import { saveDisplayName } from "@/app/account/actions"
import { Action, Field, fieldA11y } from "@/components/workspace/ui"

export function ProfileForm({ name }: { name: string }) {
  const { t } = useTranslator()
  const [result, action, pending] = useActionState(saveDisplayName, {})
  const [value, setValue] = useState(name)

  return (
    <form className="eq-form" action={action}>
      <Field id="profile-name" label={t("auth.displayName")} error={result.error}>
        <input
          {...fieldA11y("profile-name", result.error)}
          name="name"
          autoComplete="name"
          value={value}
          onChange={(event) => setValue(event.target.value)}
          required
          maxLength={80}
        />
      </Field>
      {result.saved && (
        <p className="eq-auth-feedback" role="status">
          {t("auth.displayNameSaved")}
        </p>
      )}
      <Action type="submit" disabled={pending}>
        {pending ? t("auth.saving") : t("auth.saveDisplayName")}
      </Action>
    </form>
  )
}
