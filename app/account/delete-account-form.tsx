"use client"

import { useTranslator } from "@/lib/i18n/client"
import { startTransition, useActionState } from "react"
import { ConfirmAction } from "@/components/ui/confirm-action"
import { deleteAccount } from "./actions"

export function DeleteAccountForm() {
  const { t } = useTranslator()
  const [result, action, pending] = useActionState(deleteAccount, {})

  return (
    <>
      {!result.deleted && (
        <ConfirmAction
          onConfirm={() => startTransition(action)}
          disabled={pending}
          className="eq-action eq-action-danger"
          confirmation={{
            title: t("account.deleteYourAccount"),
            description: t("account.yourProfileWillBeAnonymisedAndYour"),
            confirmLabel: t("account.deleteAccount"),
            destructive: true,
          }}
        >
          {pending ? t("account.deletingAccount") : t("account.deleteAccount")}
        </ConfirmAction>
      )}
      {result.error && <p className="eq-field-error" role="alert">{result.error}</p>}
    </>
  )
}
