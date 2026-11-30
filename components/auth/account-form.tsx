"use client"

import { isAuthApiError } from "@neon/auth/next"
import Link from "next/link"
import { useState, type FormEvent } from "react"

import { Action, Field, fieldA11y } from "@/components/workspace/ui"
import { authClient } from "@/lib/auth/client"
import { campusEmail, displayName } from "@/lib/auth/policy"

type Mode = "sign-in" | "register"
type FormMode = Mode | "verify"
const campusHint = "Use your @student.nibm.lk or @nibm.lk email."

export function AccountForm({
  initialMode,
  next,
}: {
  initialMode: Mode
  next: string
}) {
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
    ? "Verify your email"
    : registration
      ? "Create your account"
      : "Sign in"

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (pending) return
    const data = new FormData(event.currentTarget)
    const normalizedEmail = campusEmail(data.get("email"))
    const password = String(data.get("password") ?? "")
    const name = displayName(data.get("name"))
    const code = String(data.get("code") ?? "").trim()
    const errors: Record<string, string> = {}

    if (!normalizedEmail) errors.email = "Enter a valid campus email."
    if (registration && !name) errors.name = "Enter a name up to 80 characters."
    if (
      !verification &&
      (!password ||
        (registration && (password.length < 8 || password.length > 128)))
    ) {
      errors.password = registration
        ? "The password must contain 8 to 128 characters."
        : "Enter your password."
    }
    if (verification && !/^\d{6}$/.test(code))
      errors.code = "Enter the six-digit code."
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
            code: "The code is invalid or expired. Try again or request a new code.",
          })
          return
        }
        setMode("sign-in")
        setMessage("Email verified. Sign in to continue.")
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
            result.error.message ?? "Account creation failed. Try again."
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
          setMessage("Request a code to verify your email.")
        } else {
          setError(result.error.message ?? "Sign-in failed. Try again.")
        }
        return
      }
      window.location.assign(next)
    } catch {
      setError("Unable to connect. Try again.")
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
          "Unable to send a code. Check the email address and try again."
        )
        return
      }
      setMessage("Code requested. Check your inbox.")
    } catch {
      setError("Unable to connect. Try again.")
    } finally {
      setPending(false)
    }
  }

  return (
    <>
      <Link href="/" className="demo-back">
        ← EquistaAI home
      </Link>
      <h1>{heading}</h1>
      <p>
        {verification
          ? "Enter the code sent to your campus email."
          : "Access the campus lost and found workspace."}
      </p>
      <form className="demo-form" noValidate onSubmit={submit}>
        {registration && (
          <Field id="auth-name" label="Name" error={fields.name}>
            <input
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
          label="Campus email"
          hint={campusHint}
          error={fields.email}
        >
          <input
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
          <Field id="auth-code" label="Verification code" error={fields.code}>
            <input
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
            label="Password"
            hint={registration ? "Use 8 to 128 characters." : undefined}
            error={fields.password}
          >
            <input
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
          <p className="demo-field-error" role="alert">
            {error}
          </p>
        )}
        {message && (
          <p className="demo-auth-feedback" role="status">
            {message}
          </p>
        )}
        <Action type="submit" disabled={pending}>
          {pending ? "Please wait…" : verification ? "Verify email" : heading}
        </Action>
      </form>
      <div className="demo-auth-links">
        {verification ? (
          <>
            <Action variant="secondary" disabled={pending} onClick={resend}>
              Send a new code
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
              Back to sign-in
            </Action>
          </>
        ) : (
          <Link
            href={(registration ? "/workspace/sign-in" : "/workspace/register") + suffix}
          >
            {registration
              ? "Already registered? Sign in"
              : "New to EquistaAI? Create an account"}
          </Link>
        )}
      </div>
    </>
  )
}
