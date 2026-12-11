"use client"

import { useState } from "react"
import { Action } from "@/components/workspace/ui"
import { authClient } from "@/lib/auth/client"

export function SignOutButton() {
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
    <div className="demo-sign-out">
      <Action variant="secondary" disabled={pending} onClick={handleSignOut}>
        {pending ? "Signing out…" : "Sign out"}
      </Action>
      {failed && (
        <p className="demo-field-error" role="alert">
          Sign-out failed. Try again.
        </p>
      )}
    </div>
  )
}
