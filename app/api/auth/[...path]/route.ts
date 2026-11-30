import { campusEmail, displayName } from "@/lib/auth/policy"
import { auth } from "@/lib/auth/server"

const handler = auth.handler()
type AuthContext = Parameters<typeof handler.POST>[1]
const supportedPosts = new Set([
  "sign-up/email",
  "sign-in/email",
  "sign-out",
  "email-otp/send-verification-otp",
  "email-otp/verify-email",
])

export async function GET(request: Request, context: AuthContext) {
  const { path } = await context.params
  if (path.join("/") !== "get-session")
    return new Response(null, { status: 404 })
  return handler.GET(request, context)
}

export async function POST(request: Request, context: AuthContext) {
  const { path } = await context.params
  const endpoint = path.join("/")
  if (!supportedPosts.has(endpoint)) return new Response(null, { status: 404 })
  if (endpoint === "sign-out") return handler.POST(request, context)

  const input = await request.json().catch(() => null)
  const email = campusEmail(input?.email)

  if (!email) {
    return Response.json(
      {
        code: "CAMPUS_EMAIL_REQUIRED",
        message: "Use your @student.nibm.lk or @nibm.lk email.",
      },
      { status: 400 }
    )
  }
  let payload: Record<string, string> = { email }
  if (endpoint === "sign-up/email" || endpoint === "sign-in/email") {
    const password = input?.password
    const signingUp = endpoint === "sign-up/email"
    const name = displayName(input?.name)
    if (
      typeof password !== "string" ||
      password.length < (signingUp ? 8 : 1) ||
      password.length > 128 ||
      (signingUp && !name)
    ) {
      return Response.json(
        {
          code: "INVALID_ACCOUNT",
          message: "Check the account details and try again.",
        },
        { status: 400 }
      )
    }
    payload =
      signingUp && name ? { email, name, password } : { email, password }
  } else if (endpoint === "email-otp/send-verification-otp") {
    payload = { email, type: "email-verification" }
  } else {
    const otp = input?.otp
    if (typeof otp !== "string" || !/^\d{6}$/.test(otp)) {
      return Response.json(
        { code: "INVALID_OTP", message: "Enter the six-digit code." },
        { status: 400 }
      )
    }
    payload = { email, otp }
  }

  const headers = new Headers(request.headers)
  headers.delete("content-length")
  headers.set("content-type", "application/json")
  return handler.POST(
    new Request(request.url, {
      method: "POST",
      headers,
      body: JSON.stringify(payload),
    }),
    context
  )
}
