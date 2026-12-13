"use client"

import { Input } from "@/components/ui/text-controls"
import { useTranslator } from "@/lib/i18n/client"
import { useActionState, useState } from "react"
import { saveDisplayName } from "@/app/account/actions"
import { Action, Field, FormActions, FormHeader, fieldA11y } from "@/components/workspace/ui"

export function ProfileForm({ name, className = "eq-auth-form-card" }: { name: string; className?: string }) {
  const { t } = useTranslator()
  const [result, action, pending] = useActionState(saveDisplayName, {})
  const [value, setValue] = useState(name)

  return (
    <form className={"eq-form " + className} action={action}>
      <FormHeader title={t("forms.profile")} description={t("forms.profileDescription")} />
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
      {result.saved && (
        <p className="eq-auth-feedback" role="status">
          {t("auth.displayNameSaved")}
        </p>
      )}
      <FormActions>
        <Action type="submit" disabled={pending}>
          {pending ? t("auth.saving") : t("auth.saveDisplayName")}
        </Action>
      </FormActions>
    </form>
  )
}
