"use client"

import { Input } from "@/components/ui/text-controls"
import { useTranslator } from "@/lib/i18n/client"
import { isAuthApiError } from "@neon/auth/next"
import { ArrowLeftIcon, EnvelopeSimpleIcon, EyeIcon, EyeSlashIcon } from "@phosphor-icons/react"
import Link from "next/link"
import { useState, type FormEvent } from "react"

import { Action, Field, FormActions, Stepper, fieldA11y } from "@/components/workspace/ui"
import { authClient } from "@/lib/auth/client"
import { campusDomains, campusEmail, displayName } from "@/lib/auth/policy"
import { authErrorKey } from "./auth-error"
import styles from "./account-form.module.css"

type Mode = "sign-in" | "register"
type FormMode = Mode | "verify"

/** The client throws a refused request. Only a lost connection should reach the outer catch. */
function refused(cause: unknown) {
  if (isAuthApiError(cause) && cause.status !== undefined && cause.status >= 400 && cause.status < 500)
    return { error: cause }
  throw cause
}

export function AccountForm({
  initialMode,
  next,
}: {
  initialMode: Mode
  next: string
}) {
  const { t } = useTranslator()
  const campusHint = t("auth.useYourStudentNibmLkOrNibm")
  const [mode, setMode] = useState<FormMode>(initialMode)
  const [email, setEmail] = useState("")
  const [message, setMessage] = useState("")
  const [error, setError] = useState("")
  const [fields, setFields] = useState<Record<string, string>>({})
  const [pending, setPending] = useState(false)
  const [showPassword, setShowPassword] = useState(false)
  const registration = mode === "register"
  const verification = mode === "verify"
  const suffix = "?" + new URLSearchParams({ next })
  const heading = verification
    ? t("auth.verifyYourEmail")
    : registration
      ? t("auth.createYourAccount")
      : t("auth.signIn")

  /** Names the rule the address breaks, so nobody has to guess why it was refused. */
  function emailError(value: string) {
    if (campusEmail(value)) return ""
    const domain = value.trim().toLowerCase().split("@")[1]
    return domain && !campusDomains.includes(domain)
      ? t("account.notACampusEmail", { domain })
      : t("account.enterAValidCampusEmail")
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (pending) return
    const data = new FormData(event.currentTarget)
    const normalizedEmail = campusEmail(data.get("email"))
    const password = String(data.get("password") ?? "")
    const name = displayName(data.get("name"))
    const code = String(data.get("code") ?? "").trim()
    const errors: Record<string, string> = {}

    if (!normalizedEmail) errors.email = emailError(String(data.get("email") ?? ""))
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
        }).catch(refused)
        if (error) {
          setFields({ code: t(authErrorKey(error, "auth.theCodeIsInvalidOrExpiredTry")) })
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
        }).catch(refused)
        if (result.error) {
          setError(t(authErrorKey(result.error, "account.accountCreationFailedTryAgain")))
          return
        }
        setMode("verify")
        return
      }

      const result = await authClient.signIn
        .email({ email: normalizedEmail, password })
        .catch(refused)
      if (result.error) {
        if (
          result.error.code === "EMAIL_NOT_VERIFIED" ||
          result.error.code === "email_not_confirmed"
        ) {
          setMode("verify")
          setMessage(t("account.requestACodeToVerifyYourEmail"))
        } else {
          setError(t(authErrorKey(result.error, "account.signInFailedTryAgain")))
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
      }).catch(refused)
      if (result.error) {
        setError(t(authErrorKey(result.error, "account.unableToSendACodeCheckThe")))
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
        <ArrowLeftIcon size={16} aria-hidden />
        {t("account.equistaaiHome")}
      </Link>
      <section className="eq-auth-form-card">
        {initialMode === "register" && mode !== "sign-in" && (
          <Stepper size="small" label={t("account.registerSteps")} current={verification ? 1 : 0}
            steps={[t("account.stepDetails"), t("account.stepCode")]} />
        )}
        <header className="eq-form-header">
          <div>
            <h1>{heading}</h1>
            <p>
              {verification
                ? t("account.enterTheCodeSentToYourCampus")
                : t(registration ? "account.registerIntro" : "account.accessTheCampusLostAndFoundWorkspace")}
            </p>
          </div>
        </header>
        {registration && (
          <div className={styles.rule} id="campus-rule">
            <EnvelopeSimpleIcon size={26} weight="duotone" aria-hidden />
            <div>
              <strong>{t("account.campusRuleTitle")}</strong>
              <p>{t("account.campusRuleDetail")}</p>
              <ul>
                {campusDomains.map((domain) => <li key={domain}>{"@" + domain}</li>)}
              </ul>
            </div>
          </div>
        )}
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
          {verification ? (
            <p className={styles.sentTo}>
              <input type="hidden" name="email" value={email} />
              <EnvelopeSimpleIcon size={20} aria-hidden />
              <strong>{email}</strong>
            </p>
          ) : (
            <Field
              id="auth-email"
              label={t("account.campusEmail")}
              hint={registration ? undefined : campusHint}
              error={fields.email}
            >
              <Input
                {...fieldA11y("auth-email", fields.email, !registration)}
                name="email"
                type="email"
                autoComplete="email"
                placeholder={t("account.emailExample", { domain: campusDomains[0] })}
                value={email}
                onChange={(event) => {
                  setEmail(event.target.value)
                  if (fields.email) setFields((current) => ({ ...current, email: "" }))
                }}
                onBlur={() => {
                  if (email.includes("@")) setFields((current) => ({ ...current, email: emailError(email) }))
                }}
                required
                maxLength={254}
              />
            </Field>
          )}
          {verification ? (
            <Field id="auth-code" label={t("account.verificationCode")} error={fields.code}>
              <Input
                {...fieldA11y("auth-code", fields.code)}
                className={styles.code}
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
              required
              hint={registration ? t("account.use8To128Characters") : undefined}
              error={fields.password}
            >
              <span className={styles.password}>
                <Input
                  key={mode}
                  {...fieldA11y("auth-password", fields.password, registration)}
                  name="password"
                  type={showPassword ? "text" : "password"}
                  autoComplete={registration ? "new-password" : "current-password"}
                  required
                  minLength={registration ? 8 : undefined}
                  maxLength={128}
                />
                <button type="button" aria-pressed={showPassword} aria-label={t("account.showPassword")}
                  title={t("account.showPassword")} onClick={() => setShowPassword(!showPassword)}>
                  {showPassword ? <EyeSlashIcon size={20} aria-hidden /> : <EyeIcon size={20} aria-hidden />}
                </button>
              </span>
            </Field>
          )}
          {error && <p className="eq-form-error" role="alert">{error}</p>}
          {message && <p className="eq-form-success" role="status">{message}</p>}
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
