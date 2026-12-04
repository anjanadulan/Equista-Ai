"use client"

import { startTransition, useActionState } from "react"
import { ConfirmAction } from "@/components/ui/confirm-action"
import { deleteAccount } from "./actions"

export function DeleteAccountForm() {
  const [result, action, pending] = useActionState(deleteAccount, {})

  return (
    <>
      {!result.deleted && (
        <ConfirmAction
          onConfirm={() => startTransition(action)}
          disabled={pending}
          className="demo-action demo-action-danger"
          confirmation={{
            title: "Delete your account?",
            description: "Your profile will be anonymised and your open reports cancelled. Audit, handover and reward records will be kept.",
            confirmLabel: "Delete account",
            destructive: true,
          }}
        >
          {pending ? "Deleting account…" : "Delete account"}
        </ConfirmAction>
      )}
      {result.error && <p className="demo-field-error" role="alert">{result.error}</p>}
    </>
  )
}
