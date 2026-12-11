"use client"

import { useTranslator } from "@/lib/i18n/client"
import { useState } from "react"
import { Action } from "@/components/workspace/ui"
import { authClient } from "@/lib/auth/client"

export function SignOutButton() {
  const { t } = useTranslator()
  const [pending, setPending] = useState(false)
  const [failed, setFailed] = useState(false)

  async function handleSignOut() {
    setPending(true)
    setFailed(false)
    try {
      const { error } = await authClient.signOut()
      if (error) {
        setFailed(true)
        return
      }
      window.location.replace(new URL("/workspace/sign-in", window.location.origin))
    } catch {
      setFailed(true)
    } finally {
      setPending(false)
    }
  }

  return (
    <div className="eq-sign-out">
      <Action variant="secondary" disabled={pending} onClick={handleSignOut}>
        {pending ? t("auth.signingOut") : t("auth.signOut")}
      </Action>
      {failed && (
        <p className="eq-field-error" role="alert">
          {t("auth.signOutFailedTryAgain")}
        </p>
      )}
    </div>
  )
}
