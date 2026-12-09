"use client"

import { useTranslator } from "@/lib/i18n/client"
import { SignOutIcon } from "@phosphor-icons/react"
import { useState } from "react"
import { Action } from "@/components/workspace/ui"
import { authClient } from "@/lib/auth/client"

export function SignOutButton({ iconOnly = false }: { iconOnly?: boolean }) {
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

  const label = pending ? t("auth.signingOut") : t("auth.signOut")

  return (
    <div className="eq-sign-out">
      <Action
        variant={iconOnly ? "plain" : "secondary"}
        disabled={pending}
        onClick={handleSignOut}
        aria-label={iconOnly ? label : undefined}
        title={iconOnly ? label : undefined}
      >
        {iconOnly ? <SignOutIcon size={21} aria-hidden /> : label}
      </Action>
      {failed && (
        <p className="eq-field-error" role="alert">
          {t("auth.signOutFailedTryAgain")}
        </p>
      )}
    </div>
  )
}
