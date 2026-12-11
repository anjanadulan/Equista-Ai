"use client"

import { Input } from "@/components/ui/text-controls"
import { useTranslator } from "@/lib/i18n/client"
import { isAuthApiError } from "@neon/auth/next"
import Link from "next/link"
import { useState, type FormEvent } from "react"

import { Action, Field, FormActions, fieldA11y } from "@/components/workspace/ui"
import { authClient } from "@/lib/auth/client"
import { campusEmail, displayName } from "@/lib/auth/policy"

type Mode = "sign-in" | "register"
type FormMode = Mode | "verify"

export function AccountForm({
  initialMode,
  next,
}: {
  initialMode: Mode
  next: string
}) {
  const { locale, t } = useTranslator()
  const campusHint = t("auth.useYourStudentNibmLkOrNibm")
  const [mode, setMode] = useState<FormMode>(initialMode)
  const [email, setEmail] = useState("")
  const [message, setMessage] = useState("")
  const [error, setError] = useState("")
  const [fields, setFields] = useState<Record<string, string>>({})
  const [pending, setPending] = useState(false)
  const registration = mode === "register"
  const verification = mode === "verify"
  const suffix = "?" + new URLSearchParams({ next })
  const heading = verification
    ? t("auth.verifyYourEmail")
    : registration
      ? t("auth.createYourAccount")
      : t("auth.signIn")

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (pending) return
    const data = new FormData(event.currentTarget)
    const normalizedEmail = campusEmail(data.get("email"))
    const password = String(data.get("password") ?? "")
    const name = displayName(data.get("name"))
    const code = String(data.get("code") ?? "").trim()
    const errors: Record<string, string> = {}

    if (!normalizedEmail) errors.email = t("account.enterAValidCampusEmail")
    if (registration && !name) errors.name = t("account.enterANameUpTo80Characters")
    if (
      !verification &&
      (!password ||
        (registration && (password.length < 8 || password.length > 128)))
    ) {
      errors.password = registration
        ? t("account.thePasswordMustContain8To128")
        : t("account.enterYourPassword")
    }
    if (verification && !/^\d{6}$/.test(code))
      errors.code = t("account.enterTheSixDigitCode")
    setFields(errors)
    setError("")
    setMessage("")
    if (Object.keys(errors).length > 0) {
      document.getElementById("auth-" + Object.keys(errors)[0])?.focus()
      return
    }
    if (!normalizedEmail) return

    setEmail(normalizedEmail)
    setPending(true)
    try {
      if (verification) {
        const { error } = await authClient.emailOtp.verifyEmail({
          email: normalizedEmail,
          otp: code,
        })
        if (error) {
          setFields({
            code: t("auth.theCodeIsInvalidOrExpiredTry"),
          })
          return
        }
        setMode("sign-in")
        setMessage(t("account.emailVerifiedSignInToContinue"))
        return
      }

      if (registration && name) {
        const result = await authClient.signUp.email({
          email: normalizedEmail,
          name,
          password,
        })
        if (result.error) {
          setError(
            (locale === "en" ? result.error.message : undefined) ?? t("account.accountCreationFailedTryAgain")
          )
          return
        }
        setMode("verify")
        return
      }

      const result = await authClient.signIn
        .email({ email: normalizedEmail, password })
        .catch((cause: unknown) => {
          if (
            isAuthApiError(cause) &&
            cause.status !== undefined &&
            cause.status >= 400 &&
            cause.status < 500
          ) {
            return { error: cause }
          }
          throw cause
        })
      if (result.error) {
        if (
          result.error.code === "EMAIL_NOT_VERIFIED" ||
          result.error.code === "email_not_confirmed"
        ) {
          setMode("verify")
          setMessage(t("account.requestACodeToVerifyYourEmail"))
        } else {
          setError((locale === "en" ? result.error.message : undefined) ?? t("account.signInFailedTryAgain"))
        }
        return
      }
      window.location.assign(next)
    } catch {
      setError(t("account.unableToConnectTryAgain"))
    } finally {
      setPending(false)
    }
  }

  async function resend() {
    const normalizedEmail = campusEmail(email)
    if (!normalizedEmail) {
      setFields({ email: campusHint })
      return
    }
    setPending(true)
    setError("")
    setMessage("")
    setFields({})
    try {
      const result = await authClient.emailOtp.sendVerificationOtp({
        email: normalizedEmail,
        type: "email-verification",
      })
      if (result.error) {
        setError(
          t("account.unableToSendACodeCheckThe")
        )
        return
      }
      setMessage(t("account.codeRequestedCheckYourInbox"))
    } catch {
      setError(t("account.unableToConnectTryAgain"))
    } finally {
      setPending(false)
    }
  }

  return (
    <>
      <Link href="/" className="eq-back">
        {t("account.equistaaiHome")}
      </Link>
      <section className="eq-auth-form-card">
        <header className="eq-form-header">
          <div>
            <h1>{heading}</h1>
            <p>
              {verification
                ? t("account.enterTheCodeSentToYourCampus")
                : t("account.accessTheCampusLostAndFoundWorkspace")}
            </p>
          </div>
        </header>
        <form className="eq-form" noValidate onSubmit={submit}>
          {registration && (
            <Field id="auth-name" label={t("account.name")} error={fields.name}>
              <Input
                {...fieldA11y("auth-name", fields.name)}
                name="name"
                autoComplete="name"
                required
                maxLength={80}
              />
            </Field>
          )}
          <Field
            id="auth-email"
            label={t("account.campusEmail")}
            hint={campusHint}
            error={fields.email}
          >
            <Input
              {...fieldA11y("auth-email", fields.email, true)}
              name="email"
              type="email"
              autoComplete="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              readOnly={verification}
              required
              maxLength={254}
            />
          </Field>
          {verification ? (
            <Field id="auth-code" label={t("account.verificationCode")} error={fields.code}>
              <Input
                {...fieldA11y("auth-code", fields.code)}
                name="code"
                inputMode="numeric"
                autoComplete="one-time-code"
                maxLength={6}
                required
              />
            </Field>
          ) : (
            <Field
              id="auth-password"
              label={t("account.password")}
              hint={registration ? t("account.use8To128Characters") : undefined}
              error={fields.password}
            >
              <Input
                key={mode}
                {...fieldA11y("auth-password", fields.password, registration)}
                name="password"
                type="password"
                autoComplete={registration ? "new-password" : "current-password"}
                required
                minLength={registration ? 8 : undefined}
                maxLength={128}
              />
            </Field>
          )}
          {error && (
            <p className="eq-form-error" role="alert">
              {error}
            </p>
          )}
          {message && (
            <p className="eq-auth-feedback" role="status">
              {message}
            </p>
          )}
          <FormActions>
            <Action type="submit" disabled={pending}>
              {pending ? t("account.pleaseWait") : verification ? t("account.verifyEmail") : heading}
            </Action>
          </FormActions>
        </form>
        <div className="eq-auth-links">
          {verification ? (
            <>
              <Action variant="secondary" disabled={pending} onClick={resend}>
                {t("account.sendANewCode")}
              </Action>
              <Action
                variant="plain"
                disabled={pending}
                onClick={() => {
                  setMode("sign-in")
                  setFields({})
                  setError("")
                  setMessage("")
                }}
              >
                {t("account.backToSignIn")}
              </Action>
            </>
          ) : (
            <Link
              href={(registration ? "/workspace/sign-in" : "/workspace/register") + suffix}
            >
              {registration
                ? t("account.alreadyRegisteredSignIn")
                : t("account.newToEquistaaiCreateAnAccount")}
            </Link>
          )}
        </div>
      </section>
    </>
  )
}
