"use client"

import { useActionState, useState } from "react"
import { saveDisplayName } from "@/app/account/actions"
import { Action, Field, fieldA11y } from "@/components/workspace/ui"

export function ProfileForm({ name }: { name: string }) {
  const [result, action, pending] = useActionState(saveDisplayName, {})
  const [value, setValue] = useState(name)

  return (
    <form className="demo-form" action={action}>
      <Field id="profile-name" label="Display name" error={result.error}>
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
        <p className="demo-auth-feedback" role="status">
          Display name saved.
        </p>
      )}
      <Action type="submit" disabled={pending}>
        {pending ? "Saving…" : "Save display name"}
      </Action>
    </form>
  )
}
